# Волейбол — админка и приложение для игроков

Админка волейбольной группы в Бишкеке и приложение для игроков без входа.
Прод: https://voleyball-base.vercel.app.

Вся документация — в [docs/](docs/README.md): продукт и экраны
([PRODUCT.md](docs/PRODUCT.md)), архитектура
([ARCHITECTURE.md](docs/ARCHITECTURE.md)), схема базы
([DATA_MODEL.md](docs/DATA_MODEL.md)), дизайн-система
([DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)).

Правила работы, устройство кода и предметные правила — в
[CLAUDE.md](CLAUDE.md). История решений и отложенное — в
[docs/PROJECT_LOG.md](docs/PROJECT_LOG.md). Бот и фоновые задачи — в
[docs/TELEGRAM_BOT.md](docs/TELEGRAM_BOT.md).

## Что умеет

**Админка** (вход по email и паролю):
- игроки, площадки, игры; запись, отметка «пришёл», деньги и долги;
- экран игры: «Игроки», «Команды» (варианты составов, «Разбить»),
  «Партии» со счётом и табло;
- напоминания в Telegram: одно закреплённое сообщение на игру, составы,
  долги с QR, приглашение оценить;
- чеки об оплате из лички бота (`/receipts`), свой QR у каждого админа (`/qr`);
- журнал оценок (`/ratings`) с доступом, который выдаёт владелец.

**Для игроков** (без входа): вкладки «Игры», «Статистика», «Я», страница
игры с составом, командами и живым счётом, оценка ребят после игры
(`/games/<id>/rate`), табло (`/board`, `/board/<token>`).

## Стек

React 19, TypeScript, Vite 5, Tailwind v4, Radix, lucide-react,
React Router 6, TanStack Query, Supabase (Postgres, Auth, RLS, Edge
Functions на Deno + grammY). Пакетный менеджер — pnpm. Деплой фронтенда —
Vercel из `main`.

## Запуск

```bash
pnpm install
```

```bash
pnpm dev:mock
```

Мок-режим: фейковые данные из `src/mocks/`, без Supabase и входа. Изменения
живут до перезагрузки страницы.

Для работы с настоящей базой создайте `.env` по `.env.example`
(`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` — publishable-ключ, никогда не
`service_role`) и запустите `pnpm dev`.

## Команды

| Команда | Что делает |
| --- | --- |
| `pnpm dev` / `pnpm dev:mock` | Dev-сервер с Supabase / на моках |
| `pnpm test` | Юнит-тесты (vitest 2) |
| `pnpm test:sql` | Временный Postgres 16: схема, все миграции, `supabase/tests/*.test.sql` |
| `pnpm typecheck` | Типы фронтенда и edge-функций |
| `pnpm lint`, `pnpm build` | Проверки и сборка |
| `node scripts/screenshots.mjs [маршруты]` | Скриншоты в мок-режиме (390 и 1280 px, светлая и тёмная тема) |
| `node scripts/ui-checks.mjs` | Проверки интерфейса в браузере |

## База и функции

- Схема — миграции в `supabase/migrations/`, тесты — `supabase/tests/`.
- Все `authenticated` — админы; публичные данные отдаются только через RPC
  `SECURITY DEFINER`, открытые `anon`.
- Edge Functions: `telegram-bot`, `send-game-reminder`, `scheduled-tasks`,
  `receipt-file`. Секреты и настройка — в
  [docs/TELEGRAM_BOT.md](docs/TELEGRAM_BOT.md).
- Как применять миграции и выкатывать функции на прод — раздел «Деплой» в
  [CLAUDE.md](CLAUDE.md).

## Библиотека интерфейса

Все элементы — в `src/components/ui`, импорт из `@/components/ui`. Витрина
со всеми состояниями — `/ui` (только `pnpm dev` и `pnpm dev:mock`). Новый
экран собирается только из библиотеки. Токены, элементы и правила —
[docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md).

## Ошибочная оценка

Удалить отправку целиком (оценки удалятся вместе с ней), SQL Editor:

```sql
delete from rating_submissions
where game_id = '<id игры>'
  and rater_id = (select id from players where full_name = '<имя>');
```
