# Приложение для игроков (часть 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Публичные страницы собираются в одно приложение без входа. Это общая оболочка с вкладками «Игры», «Статистика» и «Я». Страница игры показывает состав, команды вечера, партии с живым счётом и кнопку «Оценить игру».

**Architecture:** Новый layout-маршрут `PublicLayout` (шапка + нижние вкладки + `<Outlet/>`) оборачивает `/g`, `/games/:id/view`, `/stats*` и `/me`. Оценка и табло остаются без вкладок. Список игр отдаёт новый RPC `get_public_games()`. `get_public_game` дополняется командами, партиями и флагом `rating_open`. Обе функции — `SECURITY DEFINER`, доступные `anon`. Заодно удаляется устаревшая колонка `game_participants.team_id`.

**Tech Stack:** Postgres (миграция + SQL-тесты), React 19, React Router 6 (layout route), TanStack Query, lucide-react.

**Spec:** `docs/superpowers/specs/2026-12-12-teams-board-public-app-design.md` (часть 3).

## Global Constraints

- Вкладки: **«Игры»** (`/g`), **«Статистика»** (`/stats`), **«Я»** (`/me`). Шапка «Волейбол» и маленькая ссылка «Вход» (у вошедшего админа вместо неё «Админка» → `/`).
- Без входа `/` ведёт на `/g`. Остальные неизвестные адреса без входа, как и раньше, ведут на `/login`. Админу доступны те же публичные адреса.
- Оценка (`/games/:id/rate`), табло (`/board`, `/board/:token`) и вход открываются **без** вкладок.
- Старые ссылки из Telegram не ломаются: `/games/:id/view`, `/games/:id/rate`, `/stats/:id` остаются как есть.
- «Игры»: ближайшие (с сегодняшнего дня по Бишкеку, `bishkek_today()`) и «Прошедшие» (последние 20). Карточка показывает:
  - дату;
  - время или «Время уточняется»;
  - площадку;
  - «идут N из M» (или «идут N», если лимита нет);
  - метку «идёт партия 18:15» либо «отменена».
- «Идут» — как везде: все, кроме `cancelled`, `absent`, `waitlist`.
- Страница игры — разделы «Состав» (идут и резерв, как сейчас), «Команды» (все команды вечера, в каждой только отмеченные «пришёл») и «Партии» (сыгранные + идущая с живым счётом).
- Кнопка «Оценить игру» видна, пока открыто окно оценки (`rating_window(...) = 'open'`).
- Живой счёт обновляется опросом раз в 5 с, только пока идёт партия. Realtime не используем.
- «Я»: если устройство помнит игрока (`vb-rate-me`, `loadMe()`), показываем его карточку. Иначе «Кто ты?» со списком из статистики. «Это не я» забывает игрока (`forgetMe()`).
- `anon` не получает ничего, кроме нового `get_public_games` и прежних публичных RPC. Публично не отдаём телефоны, деньги, telegram id и токены табло.
- `SECURITY DEFINER` — с `set search_path = public, pg_temp`.
- Интерфейс: новые элементы сначала в `@/components/ui` и на витрину `/ui`. Иконки только lucide, тексты по-русски, загрузка — скелетон.
- Выкатка:
  1. проверка прода на ссылки на `game_participants.team_id`;
  2. миграция (после «да»);
  3. слияние в `main` (после «да»).
  Edge-функции не меняются.
- Перед «готово»: `pnpm typecheck && pnpm test && pnpm lint && pnpm test:sql`.

## Review Focus

1. **Игра без времени и игра на сегодня, которая уже прошла по часам.** Без времени — «Время уточняется». Сегодняшняя игра остаётся в «ближайших» до конца дня, то есть деление идёт по дате, а не по часам (Task 1, тест границы `bishkek_today()`; Task 3, карточка без времени).
2. **Вошедший админ открывает публичные вкладки.** Он не выкидывается на `/login` и не видит админского меню; в шапке «Админка» вместо «Вход» (Task 2).
3. **Устройство помнит игрока, которого потом объединили или удалили.** «Я» не падает и не крутит скелетон вечно: показывает «Кто ты?» и забывает старый id (Task 5).
4. **Отменённая игра с командами и партиями.** Карточка помечена «отменена», кнопки «Оценить игру» нет, партии видны (Task 1, Task 4).
5. **Старые адреса и прямой заход на `/`.** `/games/:id/view` из Telegram открывается во вкладке «Игры»; `/` без входа ведёт на `/g`, а не на вход (Task 2).

---

### Task 1: SQL — список игр, расширенная игра, удаление `team_id`

**Files:**
- Create: `supabase/migrations/20261221000000_public_app.sql`
- Create: `supabase/tests/public_app.test.sql`
- Modify: `src/types/database.ts`: убрать `team_id` и FK `game_participants_team_id_fkey` у `game_participants`; добавить RPC `get_public_games: { Args: Record<string, never>; Returns: Json }`.
- Modify: `src/mocks/data.ts`: участники больше не несут `team_id`; начальные составы команд задаются прямо в `teamMembers`, и состав мок-игр остаётся прежним.

**Interfaces:**
- Produces: `get_public_games() returns json`:

  ```
  { upcoming: Card[], past: Card[] }
  Card = { id, title, game_date, start_time, end_time, status,
           venue_name: string|null, going: int, max_players: int|null,
           playing: { team_a: string, team_b: string, score_a: int|null, score_b: int|null } | null }
  ```

  - `upcoming`: `game_date >= bishkek_today()`, по возрастанию даты и времени (без времени — в конце дня), отменённые тоже.
  - `past`: `game_date < bishkek_today()`, по убыванию, `limit 20`.
- Produces: `get_public_game(uuid)` — прежние поля плюс:
  - `teams: [{ id, name, color, players: [{ full_name }] }]` — порядок команд `sort_order, created_at`; игроки только со статусом `attended`, по `position`;
  - `rounds: [{ id, team_a_id, team_b_id, score_a, score_b, status, started_at }]` — по `started_at`;
  - `rating_open: boolean`.

- [ ] **Step 1: Write the failing test** `supabase/tests/public_app.test.sql`. Стиль — как в `board.test.sql`: фикстуры в транзакции, `set local role anon`, проверки через `raise exception`. Проверяем:
  - `anon` может выполнить `get_public_games()` и `get_public_game()`.
  - Игра на `bishkek_today()` лежит в `upcoming`, а на вчера — в `past`. 22 прошедших игры → в `past` ровно 20, самая свежая первая.
  - `going` не считает `cancelled`, `absent` и `waitlist`: 3 confirmed + 1 attended + 1 waitlist + 1 cancelled → `going = 4`.
  - Идущая партия «Синие» 18:15 «Белые» → `playing = {"team_a":"Синие","team_b":"Белые","score_a":18,"score_b":15}`. Без идущей партии `playing` равен null.
  - В ответе `get_public_games()` нет ключей `phone`, `telegram_user_id`, `token` (проверка по `::text not like`).
  - `get_public_game`:
    - игрок в команде со статусом `confirmed` в `teams[].players` не попадает, а `attended` попадает;
    - `rounds` содержит сыгранную и идущую партии;
    - `rating_open` — true в день игры и false для отменённой игры.
  - Колонки `game_participants.team_id` больше нет: `information_schema.columns` её не находит.
  - Ни одна функция схемы `public` её не упоминает: `pg_get_functiondef(oid) ilike '%gp.team_id%'` даёт 0 строк.
  - `create_teams` и `merge_players` по-прежнему работают (короткий прогон).

- [ ] **Step 2:** `pnpm test:sql` → FAIL: `function get_public_games() does not exist`.

- [ ] **Step 3: Implement** `20261221000000_public_app.sql`:
  - `get_public_games()`: `language sql stable security definer set search_path = public, pg_temp`. `revoke all from public`, `grant execute to anon, authenticated`.
  - `create or replace function get_public_game(uuid)`: копия последнего определения из `20261212000100_bot_features.sql` плюс три новых ключа; `rating_open` = `rating_window(g.game_date, g.status) = 'open'`. Гранты те же.
  - `drop index if exists game_participants_team_id_idx; alter table game_participants drop column if exists team_id;`
  - Комментарий у `game_teams` поменять на «Teams for a game; players are in game_team_members.»

- [ ] **Step 4:** `pnpm test:sql` → SQL TESTS PASS. `pnpm typecheck && pnpm test` → зелёные (поправки типов и моков из списка Files).

- [ ] **Step 5: Commit** «Приложение: список игр, команды и партии в публичной игре (SQL)».

### Task 2: Оболочка `PublicLayout` и маршруты

**Files:**
- Create: `src/components/layout/PublicLayout.tsx`, `src/components/layout/PublicTabs.tsx`
- Create: `src/components/layout/PublicLayout.test.tsx`
- Modify:
  - `src/app/App.tsx`;
  - `src/components/layout/PublicShell.tsx`: оставить только колонку контента (`wide`), без строки бренда — бренд теперь в шапке;
  - `src/pages/BoardPage.tsx`: свободное табло без истории закрывается на `/g`, а не на `/stats`; обновить тест.

**Interfaces:**
- Produces:
  - `PublicLayout()` — шапка, `<Outlet/>` и `PublicTabs`. Отступ снизу под вкладки — `pb-[calc(4rem+env(safe-area-inset-bottom))]`.
  - `PUBLIC_TABS: { to: "/g" | "/stats" | "/me"; label: "Игры" | "Статистика" | "Я"; icon: LucideIcon }[]`, иконки `CalendarDays`, `ChartColumn`, `UserRound`.
  - Активность вкладки: «Игры» активна на `/g` и `/games/:id/view`, «Статистика» — на `/stats*`, «Я» — на `/me`.
- Шапка: слева бренд «Волейбол» (кружок с `Volleyball`, ссылка на `/g`), справа `Link` «Вход» → `/login`. Если `useAuth().session` есть — «Админка» → `/`.
- Вкладки видны на всех ширинах: фиксированы снизу, `max-w-md` по центру. Это мобильное приложение, сайдбара нет.

- [ ] **Step 1: Write the failing test** `PublicLayout.test.tsx`. `MemoryRouter`, `useAuth` замокан, маршруты `/g`, `/games/:id/view`, `/stats`, `/me` внутри `PublicLayout`:
  - видны вкладки «Игры», «Статистика», «Я»; на `/games/g1/view` у «Игры» стоит `aria-current="page"`;
  - без сессии в шапке ссылка «Вход» с `href="/login"`, с сессией — «Админка» с `href="/"`.

  Отдельный тест маршрутов `App` в том же файле. Для этого нужно, чтобы `App` можно было отрендерить с замоканными lazy-страницами: замокать модули страниц через `vi.mock("@/pages/…")`.
  - Без сессии `/` → видна страница `/g`.
  - Без сессии `/players` → `/login`.
  - `/games/g1/rate` рендерится без вкладок.

- [ ] **Step 2:** `pnpm vitest run src/components/layout/PublicLayout.test.tsx` → FAIL (модуля нет).

- [ ] **Step 3: Implement.** В `App.tsx` публичные маршруты переезжают в `<Route element={<PublicLayout/>}>`: `/g`, `/games/:id/view`, `/stats`, `/stats/compare`, `/stats/:id`, `/me`. Страницы `/g` и `/me` lazy (создаются в Task 3 и Task 5; до них — заглушки `PublicGamesPage` и `MePage` с одним заголовком, тест маршрутов их и ищет). В ветке «нет сессии» добавить `<Route path="/" element={<Navigate to="/g" replace/>}/>` перед `*`.

- [ ] **Step 4:** тест PASS; `pnpm typecheck && pnpm test` зелёные.

- [ ] **Step 5: Commit** «Приложение: оболочка с вкладками».

### Task 3: Вкладка «Игры» (`/g`)

**Files:**
- Modify: `src/types/domain.ts`: `PublicGameCard` и `PublicGamesList { upcoming: PublicGameCard[]; past: PublicGameCard[] }` по форме из Task 1.
- Modify: `src/services/gamesService.ts`: `getPublicList(): Promise<PublicGamesList>`, rpc `get_public_games`, разбор в `parsePublicGamesList(data: unknown): PublicGamesList`. Мусор → пустые списки, числа приводятся.
- Modify: `src/mocks/gamesService.ts`: то же из `db.games`, `isGoing`, `mockRounds` и `todayISO()`.
- Modify: `src/queries/publicQueries.ts`: `usePublicGames()`, ключ `qk.public("games")`. `refetchInterval` — 5000, если у какой-то карточки `playing != null`, иначе `false`.
- Create: `src/components/games/PublicGameCard.tsx`, `src/pages/PublicGamesPage.tsx` (заменяет заглушку), `src/pages/PublicGamesPage.test.tsx`, `src/services/gamesService.test.ts` (дописать).
- Modify: `src/components/skeletons/ScreenSkeletons.tsx`: `PublicGamesSkeleton`.

**Interfaces:**
- Consumes: `get_public_games` (Task 1), `PublicLayout` (Task 2).
- Produces: `PublicGameCard({ game }: { game: PublicGameCard })` — ссылка на `/games/:id/view`. На карточке:
  - строка 1: `formatDateHeadingRu`;
  - строка 2: `formatTimeRange(...) || "Время уточняется"` · площадка;
  - справа: «идут N из M» / «идут N»;
  - `Pill`: «идёт партия 18:15» (для счёта null — «0:0») или `tone="danger"` «отменена».

- [ ] **Step 1: Write the failing tests.**
  - `parsePublicGamesList`: из сырого JSON с числами-строками получаются числа; `playing: null` сохраняется; `null` на входе → `{upcoming: [], past: []}`.
  - `PublicGamesPage` через `renderWithQuery`, сервис замокан:
    - заголовки «Ближайшие» и «Прошедшие»;
    - карточка без времени показывает «Время уточняется»;
    - есть «идут 4 из 14» и «идёт партия 18:15»;
    - отменённая — «отменена»;
    - пустые `upcoming` → «Ближайших игр пока нет»;
    - ошибка без данных → `Banner` с текстом ошибки.

- [ ] **Step 2:** тесты FAIL.

- [ ] **Step 3: Implement.** Страница: `ScreenHeader` «Игры», секции списка из `PublicGameCard`, скелетон `PublicGamesSkeleton` по отступам загруженного экрана. «Прошедшие» показываются, только если не пусты.

- [ ] **Step 4:** тесты PASS; `pnpm typecheck && pnpm test`.

- [ ] **Step 5: Commit** «Приложение: вкладка «Игры»».

### Task 4: Страница игры — команды, партии, «Оценить игру»

**Files:**
- Modify: `src/types/domain.ts`: `PublicGameView` получает `teams: { id: string; name: string; color: string; players: { full_name: string }[] }[]`, `rounds: { id: string; team_a_id: string; team_b_id: string; score_a: number | null; score_b: number | null; status: "playing" | "finished"; started_at: string }[]` и `rating_open: boolean`.
- Modify: `src/services/gamesService.ts` (`parsePublicGameView`: старый ответ без новых ключей → `[]`, `[]`, `false`), `src/mocks/gamesService.ts` (`getPublicView` из `db.teams`, `db.teamMembers` с «пришёл», `mockRounds`, `ratingWindow`).
- Modify: `src/queries/publicQueries.ts`: `usePublicGame` получает `refetchInterval` 5000, пока в `rounds` есть `status === "playing"`.
- Modify: `src/pages/PublicGamePage.tsx`: убрать свой `PageShell` (оболочка теперь `PublicLayout` + `PublicShell`), добавить разделы.
- Create: `src/pages/PublicGamePage.test.tsx`.

**Interfaces:**
- Consumes: расширенный `get_public_game` (Task 1). Цвет команды — `colorOf` из `@/components/games/teamColor`.
- Разделы по порядку:
  1. «Состав» (прежние «Кто идёт» + «Резерв»);
  2. «Команды» — карточки как на табло вечера: точка цвета, имя, число, игроки; раздел скрыт, если команд нет;
  3. «Партии» — идущая сверху: `Pill` «идёт», крупный счёт «18 : 15», имена команд. Под ней сыгранные в обратном порядке, строкой «N  Синие 25 : 21 Белые», победитель жирным, как в `BoardPage`. Скрыт, если партий нет.
- Кнопка `Button asChild` «Оценить игру» → `/games/:id/rate` под шапкой игры, только при `rating_open`.

- [ ] **Step 1: Write the failing tests** `PublicGamePage.test.tsx`:
  - видны три заголовка, игроки команды и строка партии «25 : 21»;
  - идущая партия показывает «идёт» и «18 : 15»;
  - при `rating_open: true` есть ссылка «Оценить игру» с `href="/games/g1/rate"`, при `false` её нет;
  - отменённая игра — баннер «Игра отменена», кнопки нет;
  - без команд и партий соответствующих заголовков нет;
  - `parsePublicGameView` старого формата (без `teams`, `rounds`, `rating_open`) → пустые массивы и `false`.

- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** PASS; `pnpm typecheck && pnpm test`.
- [ ] **Step 5: Commit** «Приложение: команды и партии на странице игры».

### Task 5: Вкладка «Я» (`/me`) и статистика внутри оболочки

**Files:**
- Create: `src/components/players/PublicPlayerView.tsx`: тело `PublicPlayerPage` без загрузки и без `PublicShell`, проп `player: PublicPlayer`.
- Modify: `src/pages/PublicPlayerPage.tsx`: загрузка + `PublicPlayerView`. Поведение и тексты прежние.
- Create: `src/pages/MePage.tsx` (заменяет заглушку), `src/pages/MePage.test.tsx`.
- Modify: `src/pages/StatsPage.tsx`, `src/pages/ComparePage.tsx`: проверить, что внутри новой оболочки нет второго бренда (`PublicShell` уже без него после Task 2).

**Interfaces:**
- Consumes: `loadMe`, `saveMe`, `forgetMe` из `@/lib/ratingDraft`; `usePublicStats`, `usePublicPlayer`.
- `MePage`:
  - `loadMe()` = id и `usePublicPlayer(id)` вернул игрока → `PublicPlayerView` и под ним `Button variant="secondary"` «Это не я»: `forgetMe()` и показ «Кто ты?».
  - id нет, или игрок `null` (удалён или объединён) → `forgetMe()` и «Кто ты?»: `ScreenHeader` «Кто ты?», подзаголовок «Выбери себя — устройство запомнит», `SearchField`, список `ListRow` из `usePublicStats().players` по алфавиту. Тап → `saveMe(id)` и карточка.
  - Пока грузится — скелетон (`PublicPlayerSkeleton` или `StatsSkeleton`).
  - Состояние «кто я» держим в `useState`, инициализированном из `loadMe()`, чтобы смена сразу перерисовывала экран.

- [ ] **Step 1: Write the failing tests** `MePage.test.tsx` (`localStorage` реальный, сервисы замоканы):
  - пустое устройство → «Кто ты?»; тап по «Аня» → `localStorage["vb-rate-me"] === "p1"` и видна карточка «Аня»;
  - запомнен `p1` → сразу карточка; «Это не я» → «Кто ты?» и ключ удалён;
  - запомнен `gone`, сервис вернул `null` → «Кто ты?», ключ удалён;
  - поиск «бе» оставляет в списке только «Бек».

- [ ] **Step 2:** FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** PASS; прежние тесты `StatsPage` и `PublicPlayerPage` зелёные; `pnpm typecheck && pnpm test`.
- [ ] **Step 5: Commit** «Приложение: вкладка «Я»».

### Task 6: Скриншоты, память, проверка

**Files:** `CLAUDE.md`, `docs/PROJECT_LOG.md`.

- [ ] **Step 1:** скриншоты в мок-режиме, 390×844, светлая и тёмная тема: `/g`, `/games/game-today/view` (команды и идущая партия), `/stats`, `/me` (пустое устройство и запомненный игрок), `/games/game-today/rate` без вкладок. Посмотреть глазами и поправить.
- [ ] **Step 2:** `CLAUDE.md`:
  - публичные маршруты: `/g`, `/me`, оболочка `PublicLayout` и что открывается без вкладок;
  - «без входа `/` → `/g`»;
  - убрать фразу про устаревшую колонку `team_id`;
  - `get_public_games`;
  - «Это не я» и на `/me`.

  `docs/PROJECT_LOG.md`: запись о части 3, отложенное.
- [ ] **Step 3:** `pnpm typecheck && pnpm test && pnpm lint && pnpm test:sql` → всё зелёное.
- [ ] **Step 4: Commit** «Память: приложение для игроков». Финальное ревью ветки свежим агентом.
- [ ] **Step 5:** перед просьбой о «да» — только чтением (`execute_sql`) проверить на проде, что ни функции, ни представления не ссылаются на колонку:

  ```sql
  select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and pg_get_functiondef(p.oid) ilike '%team_id%'
    and pg_get_functiondef(p.oid) ilike '%game_participants%';
  ```

  Ожидание: в списке нет функций, читающих `gp.team_id` / `game_participants.team_id`. Каждое совпадение смотрим глазами: `game_team_members.team_id` и `game_round_players.team_id` — это норма. Представления проверяем так же через `pg_views`.

  Затем спросить у владельца «да» отдельно на миграцию `20261221000000_public_app.sql` и на слияние в `main`.
