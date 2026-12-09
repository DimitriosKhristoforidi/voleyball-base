# 🏐 Volleyball Admin

Personal admin panel for managing a casual volleyball group:
players, venues, games, attendance, payments, and a one-click
copy-ready Telegram message in Russian.

## Stack

- React 19 + TypeScript + Vite
- [shadcn/ui](https://ui.shadcn.com)-style component library built on Radix UI primitives (`@radix-ui/*`), `class-variance-authority`, and `lucide-react`
- Tailwind CSS v4 via `@tailwindcss/vite` (CSS-first config, no `tailwind.config.js`)
- React Router v6
- Supabase (Postgres, Auth, RLS) via `@supabase/supabase-js`

## Folder structure

```
src/
  app/         App + routing
  components/
    layout/    AppLayout, Sidebar (desktop), BottomNav (phones), Header, PageContainer
    ui/        UI library (see «Библиотека интерфейса»): primitives, ListRow, Pill, TapToggle, TimeField, DateField, …
    players/   PlayerFormModal, SkillRadar, PositionChips
    venues/    VenueFormModal
    games/     GameFormModal, AddParticipantsModal, TeamsBoard, GameListRow
      detail/  game screen parts: GameHeader, MoneyCard, RosterList/Row, ParticipantSheet, GameMenu, GameActionBar
  lib/         supabase client, dates, payments, roster (tap-list logic), auth, theme
  mocks/       in-memory data for `pnpm dev:mock`
  pages/       Dashboard, Players, PlayerDetail, Venues, Games, GameDetail, PublicGame, Login
  services/    playersService, venuesService, gamesService, telegramService
  styles/      Tailwind v4 entry + design tokens (Onest, light/dark)
  types/       database (Supabase) + domain types
```

## Database

The Supabase schema is created via SQL migration and lives in your
Supabase project. It contains:

- `players`, `venues`, `games`, `game_participants`
- Enums: `game_status`, `participant_status`, `payment_method`
- UUID PKs, FKs, indexes, `updated_at` triggers
- RLS enabled on every table; policies grant full CRUD to the
  `authenticated` role (admin-style personal app)

The migration is already applied to your connected project. To
regenerate it locally, run the SQL in `apply_migration` (see
`init_volleyball_schema`) via the Supabase MCP server or copy it
into `supabase/migrations/`.

### Admin-only tightening (optional)

Current policies allow any authenticated user. If you ever invite
collaborators you don't fully trust, restrict policies to a specific
user id, e.g.

```sql
create policy players_admin_only on public.players
  for all to authenticated
  using (auth.uid() = '<your-admin-user-id>')
  with check (auth.uid() = '<your-admin-user-id>');
```

…and drop the open `*_authenticated_all` policies. Or use a
`role` claim in `raw_app_meta_data` and check
`(auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'`.

## Setup

1. Install deps

   ```bash
   npm install
   ```

2. Create `.env` based on `.env.example`

   ```
   VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
   VITE_SUPABASE_ANON_KEY=<publishable-or-anon-key>
   ```

   Use the publishable key (`sb_publishable_...`) - never the
   `service_role` key in a frontend app.

3. Create an admin user in Supabase Auth (Dashboard →
   Authentication → Users → Add user). You will log in with this
   email/password.

4. Start dev

   ```bash
   npm run dev
   ```

5. Production build

   ```bash
   npm run build
   npm run preview
   ```

## Scripts

| Script              | What it does                  |
| ------------------- | ----------------------------- |
| `npm run dev`       | Vite dev server               |
| `npm run build`     | Type-check + production build |
| `npm run preview`   | Serve built app locally       |
| `npm run typecheck` | `tsc -b --noEmit`             |

## Features

- **Dashboard** - upcoming games count, active players count,
  unpaid participants, next game summary, table of upcoming games.
- **Players** - create / edit / soft-deactivate (no hard delete
  if the player has games), search by name / Telegram / phone,
  clickable Telegram link.
- **Venues** - create / edit / delete (delete is blocked by FK if
  any game references the venue), clickable map URL.
- **Games** - list with status + period filters, create / edit /
  delete; cancelled games are visually dimmed.
- **Game detail** - venue/time/price/totals cards, participants
  table with inline editing for status, attended/absent, paid +
  amount + method + note; add active players in bulk (no
  duplicates).
- **Telegram message** - generates a Russian message based on
  the game, venue and confirmed/attended participants; copy
  button.
- **Telegram bot** - send day-before reminders to your group from
  the game detail page (Supabase Edge Functions + grammY). See
  [docs/TELEGRAM_BOT.md](docs/TELEGRAM_BOT.md).

## Notes on design choices

- Plain string handling for `game_date`/`start_time` avoids
  timezone surprises across the day boundary.
- `paid_amount` defaults to `game.price_per_player` when you tick
  "paid" without specifying an amount, but you can override it.
- The data model already supports automated payment detection
  later: add a new column or a separate `payment_events` table
  referencing `game_participants.id`.
- `game_participants_unique (game_id, player_id)` prevents
  duplicate participations at the DB level.

## Мок-режим (без Supabase)

```bash
pnpm dev:mock
```

Запускает приложение на фейковых данных из `src/mocks/` (14 игроков, 2 площадки,
5 игр, вход не нужен). Изменения живут до перезагрузки страницы. Алиасы
подключаются только при `--mode mock`, в продакшен-сборку моки не попадают.

- `pnpm test` — юнит-тесты (vitest).
- `node scripts/screenshots.mjs [маршрут ...]` — скриншоты экранов в мок-режиме
  (390 и 1280 px, светлая и тёмная тема) в папку `screenshots/`. Предупреждает,
  если у страницы появился горизонтальный скролл. `/login?nosession=1` —
  страница входа.

## Библиотека интерфейса

Все элементы интерфейса лежат в `src/components/ui` и импортируются из одной
точки: `import { Button, Pill, ListRow } from "@/components/ui"`.

- Витрина со всеми элементами во всех состояниях: `/ui` (только `pnpm dev`
  и `pnpm dev:mock`, в продакшен-сборку не попадает).
- **Правило:** новый экран собирается только из `@/components/ui`. Если нужного
  элемента нет — сначала добавить его в библиотеку и на витрину, потом
  использовать.
- Анимации — CSS-классы `anim-*` в `src/styles/global.css` (вход/выход по
  `data-state` от Radix); при «уменьшить движение» в системе они отключаются.
- `node scripts/ui-checks.mjs` — проверки в браузере (центрирование модалок,
  видимость свитча, отключение анимаций).

## Оценки после игры и открытая статистика

Публичные страницы (вход не нужен):

- `/stats` — все активные игроки: рейтинг и посещаемость за 3 месяца;
  `/stats/<id>` — профиль игрока (радар поверх среднего по группе, последние
  12 игр); `/stats/compare?a=<id>&b=<id>` — сравнение двоих.
- `/games/<id>/rate` — оценка после игры: «Кто ты?» → карточки игроков
  (11 навыков, 1–10, значения заранее стоят на текущем уровне, у новых — 5) → «Отправить».
  Работает со дня игры до конца второго дня после неё, только для
  отмеченных «пришёл». С одного имени оценить игру можно один раз.

Итоговые навыки ставят только ребята: если об игроке за 90 дней есть хотя бы
3 оценки (отменённые игры не считаются), везде — статистика, деление на команды,
профиль в админке — используется их среднее на шкале 1–10. Иначе навыков и
рейтинга нет («мало оценок»). Посещаемость показывается отдельно и на рейтинг не
влияет. Старые ручные навыки (0–5) лежат в архиве `players_skills_archive`,
старые оценки — в `player_ratings_archive` (только SQL Editor).

В админке: меню игры «⋯» → «Позвать оценить» (сообщение в чат через бота) и
«Ссылка на оценку»; на главной — кнопка копирования ссылки на статистику.

### Развёртывание

1. Применить миграцию `supabase/migrations/20261203000000_peer_ratings_public_stats.sql`
   (например, `supabase db push` или SQL Editor в панели Supabase).
2. Передеплоить функцию: `SUPABASE_ACCESS_TOKEN=… pnpm deploy:functions send-game-reminder`
   (или `supabase functions deploy send-game-reminder --use-api`)
   (нужен секрет `PUBLIC_APP_URL` — адрес сайта, на него ведут ссылки).

### Ошибочная оценка

Удалить отправку целиком (оценки удалятся вместе с ней), SQL Editor:

```sql
delete from rating_submissions
where game_id = '<id игры>'
  and rater_id = (select id from players where full_name = '<имя>');
```

### Проверка SQL локально

`pnpm test:sql` — поднимает временный Postgres, применяет схему и все
миграции и прогоняет `supabase/tests/*.test.sql`.
