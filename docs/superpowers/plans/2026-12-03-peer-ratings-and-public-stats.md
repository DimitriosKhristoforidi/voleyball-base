# Оценка после игры и открытая статистика — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Публичная оценка игроков после игры по ссылке (один раз на человека) и открытая статистика; оценки ребят становятся итоговыми навыками.

**Architecture:** Новая миграция: таблицы `rating_submissions` / `player_ratings`, SQL-функция итоговых навыков и SECURITY DEFINER RPC для `anon`. Те же правила продублированы чистыми TS-функциями (`src/lib/skills.ts`, `attendance.ts`, `ratingWindow.ts`) для мок-режима и UI, обе стороны покрыты тестами на одинаковых примерах. Новые публичные страницы собираются из `@/components/ui`.

**Tech Stack:** React 19, TS, Supabase (Postgres 15+ RPC), vitest, локальный Postgres 16 для SQL-тестов, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-03-peer-ratings-and-public-stats-design.md`

## Global Constraints

- Оценка 1–5 по всем 11 навыкам (`PLAYER_ALL_SKILL_FIELDS`); «Пропустить» = нет оценки этого игрока.
- Одна отправка на (игра, оценщик) — `unique (game_id, rater_id)`; ошибка `already_rated`.
- Оценивают и оцениваются только участники со статусом `attended`; себя — нет.
- Окно оценки: `game_date ≤ сегодня ≤ game_date + 2` по `Asia/Bishkek`; отменённая игра — недоступна.
- Итоговый навык: среднее оценок ребят за 90 дней (по `game_date`), если отправок про игрока ≥ 3; иначе ручной `players.skill_*`. Округление до 0.1. Общий рейтинг = среднее заданных итоговых навыков.
- Посещаемость: игры с `game_date` в [сегодня − 90, сегодня], не `cancelled`; «был» = `attended`; знаменатель — все такие игры. «Всего игр» = все `attended`. Последние 12 игр для полоски.
- Публичные ответы не содержат: оплат, телефонов, заметок, Telegram, авторства оценок.
- Предзаполнение карточки: итоговый навык округлён и зажат в 1–5, `null` → 3.
- Новые экраны — только из `@/components/ui`.
- Миграции к боевой базе применяет владелец (или исполнитель — только после явного «да» владельца в чате).

## Review Focus

1. Один человек отправляет оценку с двух телефонов одновременно → вторая отправка получает «С этого имени уже оценили» (SQL-тест в Task 1, мок-тест в Task 3).
2. Ссылка открыта до дня игры / после окна / для отменённой игры → понятное сообщение, отправка невозможна (TS-тест Task 2, SQL-тест Task 1, страница Task 4).
3. Ровно 2 отправки про игрока → остаются ручные навыки; 3 → средние от ребят (TS-тест Task 2, SQL-тест Task 1).
4. Перезагрузка страницы оценки на середине → выбранное имя и черновики восстанавливаются (тест в Task 4).
5. Публичные RPC не отдают `phone`, `notes`, `telegram_*`, `paid_amount`, `rater_id` (SQL-тест Task 1).

---

### Task 1: Миграция + SQL-тесты на локальном Postgres

**Files:**
- Create: `supabase/migrations/20261203000000_peer_ratings_public_stats.sql`
- Create: `supabase/tests/base_schema.sql` (минимальная схема существующих таблиц по `src/types/database.ts`: enums, `players`, `venues`, `games`, `game_participants`, `game_teams`; роли `anon`, `authenticated`), `supabase/tests/ratings.test.sql`
- Create: `scripts/sql-test.sh` (initdb во временный каталог `/usr/lib/postgresql/16/bin`, запуск на сокете, `base_schema.sql` → все `supabase/migrations/*.sql` по порядку → `supabase/tests/*.test.sql` с `ON_ERROR_STOP=1`; печатает `SQL TESTS PASS`; останавливает сервер)
- Modify: `package.json` — `"test:sql": "bash scripts/sql-test.sh"`

**Interfaces (Produces):**
- Таблицы `rating_submissions(id uuid pk, game_id uuid → games on delete cascade, rater_id uuid → players on delete cascade, created_at timestamptz, unique(game_id, rater_id))`, `player_ratings(id uuid pk, submission_id uuid → rating_submissions on delete cascade, game_id uuid, ratee_id uuid → players on delete cascade, skill_power … skill_technique smallint not null check 1..5 (11 колонок), created_at, unique(submission_id, ratee_id))`. RLS включён; политики `authenticated` select/delete.
- `public.player_effective_skills()` → `table(player_id uuid, skill_* numeric (11), peer_count int, source text)`; `STABLE`, `SECURITY DEFINER`; grant `authenticated` (и внутреннее использование RPC).
- `public.get_rating_session(p_game_id uuid) → json`: `{ game: {id, game_date, start_time, end_time, status, venue_name}, window: "open"|"not_yet"|"closed"|"cancelled", players: [{id, full_name, already_rated, skills: {skill_*: int 1..5}}] }` (только `attended`, сортировка по имени). Grant `anon, authenticated`.
- `public.submit_ratings(p_game_id uuid, p_rater_id uuid, p_ratings jsonb) → json {ok: true}`; `p_ratings = [{ratee_id, skill_power, …}]`. Ошибки — `raise exception` с текстом-кодом: `rating_closed`, `not_attended`, `self_rating`, `invalid_rating`, `already_rated`. Grant `anon, authenticated`.
- `public.get_public_stats() → json`: `{ players: [{id, full_name, positions, skills, rating, peer_count, source, attended_90, games_90, games_total}], group_avg: {skill_*: numeric|null} }` (только `is_active`).
- `public.get_public_player(p_player_id uuid) → json`: поля игрока как выше + `recent: [{game_date, attended}]` (до 12, новые первыми) + `group_avg`; `null`, если игрока нет.
- «Сегодня» = `(now() at time zone 'Asia/Bishkek')::date`.

- [ ] **Step 1:** `base_schema.sql` + `sql-test.sh`; `pnpm test:sql` с пустой миграцией → схема применяется, `SQL TESTS PASS` (тестов ещё нет).
- [ ] **Step 2: Тесты `ratings.test.sql`** (сценарий: 4 игрока, игра «вчера» с 3 `attended` + 1 `absent`, игра «через неделю», отменённая игра «сегодня»; проверки через `DO $$ … ASSERT … $$` и `pg_temp`-хелпер `expect_error(sql, code)`):
  - `submit_ratings` от `attended` про двух других → ok; повтор тем же оценщиком → `already_rated`.
  - оценщик `absent` → `not_attended`; оцениваемый `absent` → `not_attended`; про себя → `self_rating`; значение 6 или отсутствующий навык → `invalid_rating`.
  - игра через неделю → `get_rating_session(...).window = 'not_yet'`, submit → `rating_closed`; игра 3 дня назад → `closed`; отменённая → `cancelled`.
  - `get_rating_session` у оценившего `already_rated = true`, у остальных `false`; `skills` в 1..5.
  - порог: про игрока 2 отправки → `source = 'manual'`, значения = ручные; добавить третью → `source = 'peers'`, `skill_serve` = среднее трёх с округлением до 0.1; отправка по игре старше 90 дней не учитывается.
  - `get_public_stats()::text` и `get_public_player(...)::text` не содержат `phone`, `notes`, `telegram`, `paid`, `rater`.
  - посещаемость игрока: 1 из 2 неотменённых игр за 90 дней → `attended_90 = 1, games_90 = 2`.
  - под ролью `anon` (`set role anon`) прямой `select` из `player_ratings` запрещён, RPC работают.
- [ ] **Step 3:** `pnpm test:sql` → FAIL (функций нет).
- [ ] **Step 4:** Написать миграцию.
- [ ] **Step 5:** `pnpm test:sql` → `SQL TESTS PASS`.
- [ ] **Step 6: Commit** `feat(db): peer ratings, effective skills and public stats RPCs`

---

### Task 2: Правила на TS

**Files:**
- Create: `src/lib/skills.ts`, `src/lib/skills.test.ts`, `src/lib/attendance.ts`, `src/lib/attendance.test.ts`, `src/lib/ratingWindow.ts`, `src/lib/ratingWindow.test.ts`
- Modify: `src/types/domain.ts` (типы ниже), `src/types/database.ts` (новые таблицы и функции)

**Interfaces (Produces):**
- `type SkillValues = Record<PlayerSkillField, number | null>`; `type SkillScores = Record<PlayerSkillField, number>` в `domain.ts`.
- `PEER_MIN = 3`, `PEER_WINDOW_DAYS = 90`.
- `effectiveSkills(manual: SkillValues, peer: { game_date: string; skills: SkillScores }[], todayIso: string): { skills: SkillValues; peer_count: number; source: "peers" | "manual" }`
- `overallRating(skills: SkillValues): number | null` (среднее заданных, 0.1).
- `groupAverage(list: SkillValues[]): SkillValues`.
- `prefillScore(v: number | null): number`.
- `attendanceStats(games: { id: string; game_date: string; status: GameStatus }[], attendedIds: ReadonlySet<string>, todayIso: string): { attended_90: number; games_90: number; games_total: number; recent: { game_date: string; attended: boolean }[] }` (`games_total` — число `attended` среди всех игр).
- `ratingWindow(game: { game_date: string; status: GameStatus }, todayIso: string): "open" | "not_yet" | "closed" | "cancelled"`.
- `todayInBishkek(now?: Date): string` в `src/lib/date.ts` (через `toLocaleDateString("en-CA", { timeZone: "Asia/Bishkek" })`).

- [ ] **Step 1: Тесты** (те же примеры, что в SQL-тесте Task 1):
  - `effectiveSkills`: 2 оценки → `source "manual"`, skills = manual; 3 оценки (serve 3, 4, 4) → `"peers"`, `skill_serve === 3.7`; оценка с `game_date` 91 день назад не считается; manual `null` при 0 оценок → `null`.
  - `overallRating({…все 4})===4`, с половиной `null` — среднее заданных; все `null` → `null`.
  - `groupAverage` пропускает `null`.
  - `prefillScore(3.6)===4`, `prefillScore(0)===1`, `prefillScore(null)===3`, `prefillScore(5.2)===5`.
  - `attendanceStats`: 2 неотменённые игры за 90 дней, был на 1 → `{attended_90:1, games_90:2}`; отменённая и будущая не считаются; `recent` — не больше 12, новые первыми.
  - `ratingWindow`: день игры → `open`; +2 дня → `open`; +3 → `closed`; −1 → `not_yet`; `cancelled` → `cancelled`.
- [ ] **Step 2:** `pnpm test` → FAIL.
- [ ] **Step 3:** Реализовать.
- [ ] **Step 4:** `pnpm test` → PASS.
- [ ] **Step 5: Commit** `feat: skills, attendance and rating window rules`

---

### Task 3: Сервисы + моки

**Files:**
- Create: `src/services/publicStatsService.ts`, `src/services/ratingsService.ts`, `src/mocks/publicStatsService.ts`, `src/mocks/ratingsService.ts`
- Modify: `src/mocks/data.ts` (таблицы `submissions`, `ratings`; оценки по `game-past` и ещё двум прошлым играм так, чтобы у части игроков было ≥ 3 отправок; `game-today` в окне; новая прошлая игра 5 дней назад — окно закрыто), `src/mocks/data.test.ts`, `src/services/playersService.ts` (+`listEffectiveSkills`), `src/mocks/playersService.ts`, `vite.config.ts` (алиасы для двух новых сервисов), `src/types/domain.ts`

**Interfaces (Produces):**
- Типы: `RatingSession { game: { id; game_date; start_time; end_time: string | null; status: GameStatus; venue_name: string | null }; window: RatingWindow; players: { id: string; full_name: string; already_rated: boolean; skills: SkillScores }[] }`, `RatingInput = { ratee_id: string } & SkillScores`, `PublicPlayerStats { id; full_name; positions: string[]; skills: SkillValues; rating: number | null; peer_count: number; source: "peers" | "manual"; attended_90; games_90; games_total }`, `PublicStats { players: PublicPlayerStats[]; group_avg: SkillValues }`, `PublicPlayer = PublicPlayerStats & { recent: { game_date: string; attended: boolean }[]; group_avg: SkillValues }`, `EffectiveSkillsRow { player_id: string; skills: SkillValues; peer_count: number; source: "peers" | "manual" }`.
- `ratingsService.getSession(gameId: string): Promise<RatingSession | null>`; `ratingsService.submit(gameId: string, raterId: string, ratings: RatingInput[]): Promise<void>` — бросает `RatingError` с `code: "already_rated" | "rating_closed" | "not_attended" | "self_rating" | "invalid_rating"` (разбор текста ошибки Supabase).
- `publicStatsService.getStats(): Promise<PublicStats>`; `publicStatsService.getPlayer(id: string): Promise<PublicPlayer | null>`.
- `playersService.listEffectiveSkills(): Promise<EffectiveSkillsRow[]>` (RPC `player_effective_skills`).
- Моки считают через функции Task 2.

- [ ] **Step 1: Тесты в `src/mocks/data.test.ts`:** повторный `submit` тем же оценщиком → `RatingError` `already_rated`; `getSession("game-today").window === "open"`, после `submit` у оценщика `already_rated`; `getStats()` — нет полей `phone`/`notes` у игроков; у игрока с ≥ 3 мок-отправками `source === "peers"`.
- [ ] **Step 2:** `pnpm test` → FAIL.
- [ ] **Step 3:** Реализовать сервисы и моки.
- [ ] **Step 4:** `pnpm test && pnpm typecheck` → PASS.
- [ ] **Step 5: Commit** `feat: ratings and public stats services`

---

### Task 4: Страница оценки `/games/:id/rate`

**Files:**
- Create: `src/pages/RateGamePage.tsx`, `src/lib/ratingDraft.ts`, `src/lib/ratingDraft.test.ts`
- Modify: `src/app/App.tsx` (публичный маршрут, без входа)

**Interfaces:**
- Consumes: Task 3 `ratingsService`, Task 2 `prefillScore`, библиотека UI (`ScreenHeader`, `Avatar`, `ListRow`, `Rating`-подобные кнопки 1–5 — через `Rating` с `max=5`, `Button`, `ActionBar`, `Banner`, `ProgressBar`, `EmptyState`).
- `ratingDraft.ts`: `loadDraft(gameId: string): Draft | null`, `saveDraft(gameId: string, d: Draft): void`, `clearDraft(gameId: string)`, `loadMe(): string | null`, `saveMe(playerId: string)`; `Draft = { raterId: string; index: number; scores: Record<string, SkillScores | "skip"> }`; `buildSubmission(order: string[], scores: Draft["scores"]): RatingInput[]` (пропущенные и не открытые не попадают). Обращения к `localStorage` в `try/catch`.
- Экраны: «Кто ты?» (уже оценившие — `muted`, неактивны; запомненное имя сверху выделено) → карточки (прогресс «3 / 9», группы «Общие»/«Волейбольные», 5 кнопок на навык, «Пропустить», «← Назад», «Дальше →») → итог («Оценено N, пропущено M», «Отправить») → «Спасибо!» + ссылка на `/stats`. Окно не `open` → `EmptyState` с текстом «Оценка откроется в день игры» / «Оценка закрыта» / «Игра отменена». Ошибка `already_rated` → `Banner` «С этого имени уже оценили эту игру» и возврат к выбору.

- [ ] **Step 1: Тесты `ratingDraft.test.ts`:** `saveDraft`→`loadDraft` возвращает то же; повреждённый JSON → `null`; `buildSubmission(["a","b","c"], {a: scores, b: "skip"})` → только `a`.
- [ ] **Step 2:** `pnpm test` → FAIL; реализовать; PASS.
- [ ] **Step 3:** Страница.
- [ ] **Step 4:** Playwright (мок): пройти оценку за «Алексей Ким» по `game-today` (2 игрока «Дальше», 1 «Пропустить»), перезагрузить на середине → прогресс на месте; отправить → «Спасибо!»; открыть снова → «Алексей Ким» помечен «уже оценил»; открыть ссылку прошлой игры вне окна → «Оценка закрыта». Скриншоты 390/1280.
- [ ] **Step 5: Commit** `feat: post-game rating page`

---

### Task 5: Статистика `/stats`, `/stats/:id`, `/stats/compare`

**Files:**
- Create: `src/pages/StatsPage.tsx`, `src/pages/PublicPlayerPage.tsx`, `src/pages/ComparePage.tsx`
- Modify: `src/components/players/SkillRadar.tsx` (опциональные `overlay?: { values: SkillValues; tone: "muted" | "money" }[]` — дополнительные многоугольники; `player` → принимает `SkillValues`), `src/app/App.tsx`

**Interfaces:**
- Consumes: Task 3 `publicStatsService`, Task 2 `overallRating`.
- `/stats`: `Segmented`/`Pill` сортировка «Рейтинг»/«Посещаемость», `ListRow` (Avatar, имя, позиции, справа `★ 4.6` и `9/12`), кнопка «Сравнить» → `/stats/compare`.
- `/stats/:id`: шапка (Avatar lg, имя, рейтинг, «оценок от ребят: N» или «стартовые навыки»), два радара с наложенным `group_avg`, полоски 11 навыков, посещаемость (число + полоска последних 12: ● / ○), кнопка «Сравнить с…».
- `/stats/compare?a=&b=`: два `AppSelect` игроков, наложенные радары (второй — `money`), таблица навыков «A · навык · B».

- [ ] **Step 1:** Реализовать.
- [ ] **Step 2:** `pnpm typecheck && pnpm test` → PASS; скриншоты `/stats`, `/stats/p1`, `/stats/compare?a=p1&b=p5` 390/1280 светлая/тёмная; Playwright: в DOM `/stats` нет телефонов игроков из мок-данных.
- [ ] **Step 3: Commit** `feat: public stats pages`

---

### Task 6: Админка и бот

**Files:**
- Modify: `src/lib/teams.ts` + `src/components/games/TeamsBoard.tsx` (делить по итоговым навыкам: `computeAutoSplit` получает `skillsByPlayer: Map<string, SkillValues>`), `src/pages/PlayerDetailPage.tsx` (итоговые навыки + подпись источника), `src/components/players/PlayerFormModal.tsx` (заголовок «Стартовые навыки»), `src/components/games/detail/GameMenu.tsx` + `src/pages/GameDetailPage.tsx` («Позвать оценить», «Ссылка на оценку»), `src/lib/telegramPreview.ts` (+`buildRatingPreview(game, url)`), `src/lib/publicGameUrl.ts` (+`getRateGameUrl(id)`, `getStatsUrl()`), `src/services/telegramService.ts` (+`sendRatingInvite(gameId)`), `src/mocks/telegramService.ts`, `src/pages/DashboardPage.tsx` (пункт «Ссылка на статистику»), `supabase/functions/send-game-reminder/index.ts` + `_shared/telegram-message.ts` (`mode: "rating"` → `buildRatingMessage(game, publicAppUrl)`, требует ≥ 1 `attended`), существующие тесты `teams`.

**Interfaces:**
- `computeAutoSplit(participants, teams, skillsByPlayer)`; существующие тесты/вызовы обновить.
- «Позвать оценить» доступно, когда `ratingWindow(game, todayInBishkek()) === "open"` и есть хотя бы один `attended`; иначе пункт disabled с подсказкой.

- [ ] **Step 1: Тесты:** `buildRatingPreview` содержит дату игры и ссылку `…/games/<id>/rate`; `computeAutoSplit` с `skillsByPlayer` балансирует по переданным значениям (игрок с ручными 1 и итоговыми 5 считается как 5).
- [ ] **Step 2:** `pnpm test` → FAIL; реализовать; PASS.
- [ ] **Step 3:** `pnpm typecheck`; Deno-функцию проверить `deno check` если `deno` доступен, иначе чтением (Ruling в журнал).
- [ ] **Step 4:** Скриншоты: меню игры, профиль игрока в админке.
- [ ] **Step 5: Commit** `feat: rating invite, effective skills in admin`

---

### Task 7: Документация и финальная проверка

**Files:** `README.md`, `docs/TELEGRAM_BOT.md`

- [ ] **Step 1:** README: «Оценки и статистика» — ссылки `/stats`, `/games/:id/rate`; правило навыков; развёртывание (применить миграцию `20261203000000_…`, передеплоить `send-game-reminder`); как удалить ошибочную оценку (SQL: `delete from rating_submissions where game_id = … and rater_id = …`). TELEGRAM_BOT.md: режим `rating`.
- [ ] **Step 2:** `pnpm test && pnpm test:sql && pnpm typecheck && pnpm build && node scripts/ui-checks.mjs` → всё PASS; `node scripts/screenshots.mjs` без ошибок.
- [ ] **Step 3: Commit** `docs: ratings and public stats`
