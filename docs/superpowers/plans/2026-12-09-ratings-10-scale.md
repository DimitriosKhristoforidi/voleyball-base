# Оценки с нуля на шкале 1–10 — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** навыки и рейтинг только от оценок ребят, шкала 1–10 везде, старые ручные навыки и оценки — в архив и стереть.

**Architecture:**
- **База.** Одна новая миграция: архивы, удаление `players.skill_*`, проверки 1..10, пересоздание функций.
- **Фронтенд.** Общие правила в `src/lib/skills.ts` и `src/lib/teams.ts`. Изменения компонентов `Rating`, `SkillRadar` и `SkillBars`. Страницы переходят на источник `peers | none`.

**Tech Stack:** Postgres (Supabase), React 19 + TS, vitest 2, Playwright (мок-режим).

**Spec:** `docs/superpowers/specs/2026-12-09-ratings-10-scale-design.md`

## Global Constraints

- **Шкала оценки** — целые 1..10. Итоговые навыки и рейтинг — 1.0–10.0 с округлением до 0.1. `PLAYER_SKILL_MAX = 10`.
- **Итоговые навыки** считаются при ≥3 оценках за 90 дней по `game_date`, без отменённых игр. Иначе навыки `null`, источник `"none"`.
- **Предзаполнение:** `round(итоговый навык)`, ограниченный 1..10. Если навыка нет — 5.
- **Среднее по группе** — по активным игрокам с `source = "peers"`. Если таких нет, все поля `null`.
- **Права и настройки функций.**
  - У всех SECURITY DEFINER функций `set search_path = public, pg_temp`.
  - Права `anon` и `authenticated` как сейчас, архивы закрыты для обоих.
- **Тексты:**
  - «мало оценок» — в списке;
  - «Пока мало оценок — нужно 3 за 90 дней» — в профиле;
  - «Оценок ещё мало — поставь, как видишь» — на карточке оценки без навыков.
- **Ключ черновика** — `vb-rate-draft:v2:<gameId>`.
- **Интерфейс** собирается только из `@/components/ui`. Коммиты от владельца, без `Co-Authored-By`.

## Review Focus

- **Никто на игре не оценён.** Деление на команды равно по числу людей и не падает. Тест в задаче 2.
- **Оценённых меньше половины.** Неоценённые получают среднюю силу, составы не перекошены. Тест в задаче 2.
- **В группе нет ни одного игрока с рейтингом.** `/stats` и профиль не падают, линия среднего не рисуется, сортировка по рейтингу стабильна. Тест в задаче 4 (StatsPage) и проверка скриншотом в задаче 6.
- **Старый черновик 1–5 в localStorage** не подхватывается. Тест в задаче 2.
- **Ряд 1…10 на 320px** не даёт горизонтального скролла. Проверка `scripts/screenshots.mjs` в задаче 6.

---

### Task 1: Миграция базы и SQL-тесты

**Files:**
- Create: `supabase/migrations/20261210000000_ratings_10_scale.sql`
- Modify: `supabase/tests/ratings.test.sql` (переписать под 1–10 и `none`)

**Interfaces:** Produces (RPC JSON). `get_rating_session().players[]` получает новое поле `has_skills: boolean` (`source = 'peers'`).
Остальные поля:
- `get_public_stats().players[]` и `get_public_player()` получают:
  - `skills` — каждое поле `numeric | null`;
  - `rating` — `numeric | null`;
  - `source` — `'peers' | 'none'`.
- В `group_avg` поля могут быть `null`.
- В `get_rating_session().players[].skills` — целые 1..10.

- [ ] **Step 1: Переписать тесты.**
  - `pg_temp.r` и все значения перевести на 1..10.
  - `players.skill_*` в фикстурах больше не вставлять: после миграции колонок нет.
  - Новые утверждения:
    - `information_schema.columns` не содержит `players.skill_*`;
    - архивы `players_skills_archive` и `player_ratings_archive` существуют, RLS включён, у `anon` и `authenticated` нет select. Заполнение архива SQL-тест не видит: тесты идут после всех миграций, поэтому оно проверяется отдельным прогоном. Перед миграцией в тестовую базу вставляется игрок с навыками, после миграции проверяется архив (`scripts/sql-test.sh` получает файл `supabase/tests/pre/*.sql`, который выполняется перед последней миграцией);
    - `submit_ratings` принимает 10 и 1.0, отклоняет 0, 11 и 2.5 (`invalid_rating`);
    - при 2 оценках источник `none`, навыки `null`, `rating` `null`;
    - при 3 — `peers`, среднее (например 6, 8, 8 → 7.3);
    - предзаполнение: игрок без навыков → 5, со средним 7.3 → 7;
    - `group_avg` — по игрокам с `peers`; когда таких нет, `skill_serve` равен `null`.
  - Тесты «отменённая игра не считается» и «pg_temp» сохранить.
- [ ] **Step 2:** Запустить `pnpm test:sql` → ожидается FAIL (колонки ещё есть, проверки 1..5).
- [ ] **Step 3: Написать миграцию по разделу «База» спеки, в таком порядке:**
  1. Создать `players_skills_archive`, заполнить его, включить RLS, сделать revoke.
  2. Создать `player_ratings_archive`: строки `player_ratings` плюс `rater_id`, `archived_at`.
  3. `delete from rating_submissions`.
  4. Сделать drop и add check-ограничений 1..10 в `player_ratings`. Имена ограничений берутся из `pg_constraint` через блок `do $$` по `conrelid = 'player_ratings'::regclass` и `contype = 'c'`.
  5. Удалить 11 колонок из `players`.
  6. `create or replace` для функций `player_effective_skills`, `rating_prefill`, `submit_ratings` (in (1..10)), `public_player_stats`, `public_group_avg`.
  7. Права для `player_effective_skills` и хелперов повторить так, как в миграции `20261203000000`.
- [ ] **Step 4:** Запустить `pnpm test:sql` → ожидается `SQL TESTS PASS`.
- [ ] **Step 5:** Коммит `feat(db): ratings on a 1–10 scale, peers only, archive and wipe old skills`.

### Task 2: Правила в TS: типы, навыки, команды, черновик

**Files:**
- Modify:
  - `src/types/domain.ts`
  - `src/types/database.ts` (убрать `skill_*` из `players`)
  - `src/lib/skills.ts`
  - `src/lib/teams.ts`
  - `src/lib/ratingDraft.ts`
- Test:
  - `src/lib/skills.test.ts`
  - `src/lib/teams.test.ts`
  - `src/lib/ratingDraft.test.ts`

**Interfaces:** Produces:
- `type SkillSource = "peers" | "none"`.
- `PLAYER_SKILL_MAX = 10`.
- `PLAYER_RATING_DEFAULT = 5`.
- `Player` больше не содержит `skill_*`.
- `effectiveSkills(peer: { game_date: string; skills: SkillScores }[], todayIso: string): { skills: SkillValues; peer_count: number; source: SkillSource }` — параметра `manual` больше нет.
- `prefillScore(v: number | null): number` — 1..10, `null` → 5.
- `overallRating` и `groupAverage` — без изменения сигнатур.
- `computeAutoSplit(participants, teamIds, skillsByPlayer?: ReadonlyMap<string, SkillValues>)` — навыки берутся **только** из карты.
- `playerHasSkills`, `playerSkillTotal`, `playerSkillAverage` остаются. Принимают `Partial<SkillValues>`.

- [ ] **Step 1: Тесты.**
  - `skills.test.ts`:
    - 2 оценки → `{ source: "none", skills: все null, peer_count: 2 }`;
    - 3 оценки (6, 8, 8 по подаче) → `skill_serve` 7.3;
    - отменённая игра в `effectiveSkills` уже не приходит, отбор на стороне вызывающего;
    - `prefillScore(null)` = 5, `prefillScore(7.5)` = 8, `prefillScore(0)` = 1, `prefillScore(12)` = 10.
  - `teams.test.ts`:
    - без карты навыков 6 игроков на 2 команды → по 3;
    - если оценены 2 из 6 (сумма 100 и 20), неоценённые получают силу 60. Итоговые суммы команд различаются не больше, чем на 60;
    - участник `absent` уходит на скамейку.
  - `ratingDraft.test.ts`: запись в `vb-rate-draft:g1` (старый ключ) → `loadDraft("g1")` = null; `saveDraft` пишет в `vb-rate-draft:v2:g1`.
- [ ] **Step 2:** `pnpm test` по этим файлам → FAIL.
- [ ] **Step 3: Реализовать.**
  - `teams.ts`: сила игрока = `playerSkillTotal` по карте. У неоценённых сила = средней силе оценённых игроков игры. Дальше жадное распределение: всех по силе по убыванию, каждого в самую слабую команду. Если оценённых нет — раунд-робин по перемешанному списку, как сейчас.
- [ ] **Step 4:** `pnpm test` → PASS для этих файлов. `pnpm typecheck` покажет ошибки в потребителях, их чинят задачи 3–5.
- [ ] **Step 5:** Коммит `feat: 1–10 skill rules, peers-only effective skills, balanced split with unrated as average`.

### Task 3: Компоненты: Rating на 10, радар, полосы, витрина

**Files:**
- Modify:
  - `src/components/ui/Rating.tsx`
  - `src/components/players/SkillRadar.tsx`
  - `src/components/players/SkillBars.tsx`
  - `src/pages/UiShowcasePage.tsx`
- Delete: `src/components/players/SkillRating.tsx`
- Test: `src/components/ui/ui.test.tsx`

**Interfaces:**
- `Rating({ label, value, onChange?, max = 10, allowZero? })`. Если `max > 5` и есть `onChange`, раскладка такая:
  - корневой элемент `div` на всю ширину;
  - подпись `label` текстом сверху;
  - ниже `role="group"` с `max` кнопками `flex-1 h-10`.
  
  Кнопки остаются с `aria-label="<label>: n"` и `aria-pressed`. Закрашена только выбранная, а не все до неё. Повторное нажатие на выбранную **не** сбрасывает значение, если не задан `allowZero`. Режим только для чтения без изменений.
- `SkillRadar`: `LEVELS = 5`, кольца на `R * level / 5`, значения делятся на `PLAYER_SKILL_MAX`.

- [ ] **Step 1: Тесты в `ui.test.tsx`:**
  - `Rating` с `max={10}` рисует 10 кнопок;
  - нажатие «7» вызывает `onChange(7)`;
  - `aria-pressed` стоит только у текущей.
  
  Старые тесты подстроить под новый дефолт.
- [ ] **Step 2:** Тест → FAIL.
- [ ] **Step 3:** Реализовать. Витрина: пример 1–10 и пример «только показать» `7.4`.
- [ ] **Step 4:** Тест → PASS.
- [ ] **Step 5:** Коммит `feat(ui): 10-point Rating row, radar and bars on a 10 scale`.

### Task 4: Сервисы, моки, публичные страницы, страница оценки

**Files:**
- Modify:
  - `src/services/playersService.ts` (`source: r.source === "peers" ? "peers" : "none"`)
  - `src/mocks/data.ts` (без `skill_*` у игроков; оценки 1–10; у p5 и p2 ≥3 оценок, у остальных меньше)
  - `src/mocks/derived.ts`
  - `src/mocks/ratingsService.ts`
  - `src/pages/RateGamePage.tsx`
  - `src/pages/StatsPage.tsx`
  - `src/pages/PublicPlayerPage.tsx`
  - `src/pages/ComparePage.tsx`
- Test:
  - `src/mocks/data.test.ts`
  - `src/pages/StatsPage.test.tsx`

- [ ] **Step 1: Тесты.**
  - `data.test.ts`: есть игроки с `source "peers"` и `"none"`; у `"none"` значение `rating` равно null.
  - `StatsPage.test.tsx`: при сортировке по рейтингу игроки с `rating null` идут последними и показывают «мало оценок».
- [ ] **Step 2:** Тесты → FAIL.
- [ ] **Step 3: Реализовать по разделу «Интерфейс» спеки.**
  - `RateGamePage`: подсказка «Оценок ещё мало — поставь, как видишь», когда у ratee нет итоговых навыков. Признак — новое поле `has_skills: boolean` в `RatingSessionPlayer`. В SQL его отдаёт `get_rating_session`: `e.source = 'peers'`. Добавить в миграцию задачи 1, если ещё нет.
  - `PublicPlayerPage`: при `source = "none"` вместо радара текст «Пока мало оценок — нужно 3 за 90 дней».
  - `ComparePage`: у игрока без навыков нет слоя на радаре и прочерки.
- [ ] **Step 4:** `pnpm test` → PASS.
- [ ] **Step 5:** Коммит `feat: public pages and rating card on the 1–10 peers-only rating`.

### Task 5: Админка без ручных навыков

**Files:**
- Modify:
  - `src/components/players/PlayerFormModal.tsx` (убрать блок навыков и предпросмотр радара)
  - `src/pages/PlayerDetailPage.tsx` (итоговые навыки только для чтения или «мало оценок»; `/ 10`)
  - `src/pages/PlayersPage.tsx` (рейтинг из `listEffectiveSkills`)
  - `src/components/games/TeamsBoard.tsx`
  - `src/pages/GameDetailPage.tsx` (сумма силы только из карты)
  - `src/services/playersService.ts` (create/update без `skill_*`)
  - `src/mocks/playersService.ts`

- [ ] **Step 1:** `pnpm typecheck` → ошибки только в этих файлах.
- [ ] **Step 2:** Исправить файлы. `pnpm typecheck && pnpm test` → чисто.
- [ ] **Step 3:** Коммит `feat(admin): no manual skills; effective peer rating in player screens`.

### Task 6: Проверка, документация, память

**Files:**
- Modify:
  - `README.md` (раздел оценок: 1–10, только от ребят)
  - `CLAUDE.md` (предметные правила)
  - `docs/PROJECT_LOG.md`

- [ ] **Step 1:** Прогнать `pnpm typecheck && pnpm test && pnpm test:sql && pnpm build`. Ожидается: всё зелёное.
- [ ] **Step 2:** Прогнать `node scripts/screenshots.mjs /games/game-today/rate /stats /stats/p5 /stats/p1 /players /players/p5` и посмотреть снимки. Проверить:
  - нет горизонтального скролла на 390px;
  - ряд 1–10 читается;
  - «мало оценок» на месте.

  Пройти оценку в браузере на моках.
- [ ] **Step 3:** Обновить документы, сделать коммит `docs: 1–10 peers-only ratings`. Отправить ветку.
