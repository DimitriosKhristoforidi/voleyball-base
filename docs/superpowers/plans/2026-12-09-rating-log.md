# Журнал оценок — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** владелец и выбранные им админы видят по каждой игре, кто кого как оценил; остальные админы оценки больше не читают.

**Architecture:** таблица `rating_log_access` + DEFINER-функция `can_view_ratings()` закрывают RLS на `rating_submissions` и `player_ratings`. Журнал читается прямым запросом supabase-js, доступ — через RPC. Чистые функции группировки в `src/lib/ratingLog.ts` общие для сервиса и мока.

**Tech Stack:** Postgres/RLS, supabase-js, React 19, vitest 2.

**Spec:** [docs/superpowers/specs/2026-12-09-rating-log-design.md](../specs/2026-12-09-rating-log-design.md)

## Global Constraints

- Все SECURITY DEFINER функции: `set search_path = public, pg_temp`.
- Новые функции выполняет только `authenticated`; у `anon` и `public` `revoke execute`.
- Ошибки: `not_owner`, `owner_locked` (текст исключения ровно такой).
- Email владельца нигде в репозитории не пишем; владельца в миграции нет.
- Публичные RPC не меняются.
- Экраны только из `@/components/ui`; на 320px нет горизонтального скролла.
- Шкала 1–10, порядок навыков — `PLAYER_ALL_SKILL_FIELDS`.

## Review Focus

1. Админ без доступа открывает `/ratings` или `/ratings/:id` по прямой ссылке → «Нет доступа», а не пустой журнал или падение.
2. Владелец пытается выключить доступ себе → переключатель выключен, база отвечает `owner_locked`.
3. Игра без отправок открыта в `/ratings/:id` → пустое состояние «Пока никто не оценил».
4. Оценивающий или оценённый игрок удалён → каскад удалил его строки, журнал не падает на `null` имени.
5. Пока `my_rating_access` грузится, вкладка «Оценки» не мигает у тех, у кого доступа нет (показываем только после ответа `can_view`).

---

### Task 1: База — доступ к журналу

**Files:**
- Create: `supabase/migrations/20261211000000_rating_log_access.sql`
- Modify: `supabase/tests/base_schema.sql` (заглушка `auth`)
- Create: `supabase/tests/rating_log.test.sql`

**Interfaces — Produces:**
- `can_view_ratings() returns boolean`
- `my_rating_access() returns json {can_view, is_owner}`
- `list_rating_access() returns table(user_id uuid, email text, can_view boolean, is_owner boolean)` по `email`
- `set_rating_access(p_user_id uuid, p_can_view boolean) returns void`

- [ ] Заглушка в `base_schema.sql`: `create schema auth; create table auth.users(id uuid primary key, email text); create function auth.uid() returns uuid ... nullif(current_setting('request.jwt.claim.sub', true), '')::uuid`; `grant usage on schema auth to authenticated, anon`.
- [ ] Тест `rating_log.test.sql` (под `set role authenticated` + `set request.jwt.claim.sub`):
  - пользователь без доступа: `count(*) from player_ratings` = 0, `my_rating_access()` = `{can_view:false,is_owner:false}`, `list_rating_access()` → `not_owner`, `set_rating_access` → `not_owner`;
  - владелец: видит строки, `list_rating_access` возвращает всех users с флагами, выдаёт доступ другому → тот видит строки; снимает → снова 0;
  - `set_rating_access(owner, false)` → `owner_locked`;
  - второй владелец нарушает уникальный индекс;
  - `anon` не может выполнить новые функции; у всех четырёх `pg_temp` в `proconfig`;
  - `get_public_stats()` от `anon` работает.
- [ ] `pnpm test:sql` → FAIL (нет функций).
- [ ] Миграция по спеке (таблица, индекс `rating_log_access_one_owner on (is_owner) where is_owner`, RLS без политик, revoke, функции, пересоздание четырёх политик с `using (public.can_view_ratings())`).
- [ ] `pnpm test:sql` → `SQL TESTS PASS`.
- [ ] Commit.

### Task 2: Сервис и чистая логика журнала

**Files:**
- Modify: `src/types/domain.ts`, `src/types/database.ts` (таблицы `rating_submissions`, `player_ratings`, четыре RPC)
- Create: `src/lib/ratingLog.ts`, `src/lib/ratingLog.test.ts`
- Create: `src/services/ratingLogService.ts`, `src/mocks/ratingLogService.ts`
- Modify: `src/mocks/data.ts` (у `MockSubmission` поле `created_at`)

**Interfaces — Produces (domain.ts):**
```ts
interface RatingAccess { can_view: boolean; is_owner: boolean }
interface RatingAccessRow extends RatingAccess { user_id: string; email: string }
interface RatingLogGame { game_id: string; game_date: string; start_time: string; venue_name: string | null; raters: number }
interface RatingLogEntry extends SkillScores { ratee_id: string; ratee_name: string; avg: number }
interface RatingLogSubmission { id: string; rater_id: string; rater_name: string; created_at: string; entries: RatingLogEntry[] }
```
`src/lib/ratingLog.ts`:
- `scoreAvg(s: SkillScores): number` — среднее 11, округление до 0.1.
- `toLogSubmissions(rows: RawSubmission[]): RatingLogSubmission[]` — сортировка по `created_at` по возрастанию, записи по имени оценённого, `null`-имя → «Удалённый игрок».
- `toLogGames(rows: RawGameSubmission[]): RatingLogGame[]` — группирует отправки по игре, `raters` = число отправок, сортировка по `game_date desc, start_time desc`.

`ratingLogService`: `getAccess(): Promise<RatingAccess>`, `listGames(): Promise<RatingLogGame[]>`, `getGameLog(gameId): Promise<RatingLogSubmission[]>`, `listAccess(): Promise<RatingAccessRow[]>`, `setAccess(userId, canView): Promise<void>`. Мок: мок-пользователь — владелец, плюс 2 фейковых аккаунта.

- [ ] Тесты `ratingLog.test.ts`: `scoreAvg` (все 7, сервис 9 → 7.2), порядок отправок и записей, «Удалённый игрок», группировка/сортировка игр и `raters`.
- [ ] FAIL → реализация → PASS. Commit.

### Task 3: Экраны и навигация

**Files:**
- Create: `src/lib/useRatingAccess.ts` (хук `useRatingAccess(): RatingAccess | null`, кеш на модуль, сброс при смене сессии)
- Create: `src/pages/RatingsPage.tsx`, `src/pages/RatingLogPage.tsx`, `src/pages/RatingAccessPage.tsx`
- Create: `src/components/ratings/RatingLogCard.tsx` (+ на витрину `/ui` не нужно: собрана из библиотеки)
- Modify: `src/app/App.tsx`, `src/components/layout/NavLinks.tsx`, `BottomNav.tsx`, `GameMenu.tsx`, `GameDetailPage.tsx`
- Test: `src/pages/RatingLogPage.test.tsx`

- [ ] Тест: `RatingLogPage` при `can_view:false` показывает «Нет доступа»; при доступе показывает имя оценивающего, «оценил 2», средние и 11 цифр.
- [ ] Реализация:
  - `NAV_ITEMS` + `useNavItems()`: пункт `{ to: "/ratings", label: "Оценки", icon: ClipboardList }` только при `access?.can_view`; `BottomNav` — `grid-cols-4`/`grid-cols-5` по длине.
  - Маршруты `/ratings`, `/ratings/access`, `/ratings/:gameId`.
  - Короткие подписи: Сил, Скор, Прыж, Техн, Вын, Инт, Под, Блок, Связ, Атак, Приём; сетка `grid-cols-6` (две строки), числа по центру.
  - `GameMenu`: проп `onOpenRatingLog?: () => void`; пункт «Кто как оценил» только если проп задан.
  - `/ratings/access`: строки email + `AppSwitch`; у владельца подпись «владелец», `isDisabled`.
- [ ] `pnpm typecheck && pnpm test`, скриншоты 320/390 в моке, проверка `scrollWidth <= innerWidth`.
- [ ] Commit.

### Task 4: Документация и память

- [ ] CLAUDE.md: маршруты `/ratings*`, правило «оценки читают только владелец и выданные им», команда назначения владельца (без email).
- [ ] PROJECT_LOG: запись о фиче и выкатке.
- [ ] Commit, push.
