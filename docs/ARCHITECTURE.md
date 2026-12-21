# Архитектура

Как устроен код: из чего собрано, куда идут данные, где что лежит.
Правила, которые нельзя нарушать, — в [CLAUDE.md](../CLAUDE.md), раздел
«Устройство кода». Схема базы — [DATA_MODEL.md](DATA_MODEL.md), внешний
вид — [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md), бот —
[TELEGRAM_BOT.md](TELEGRAM_BOT.md).

## Общая схема

```
 Телефон / браузер                         Telegram
 ┌──────────────────────────┐              ┌──────────────┐
 │ React SPA (Vercel)       │              │ группа, личка│
 │  админка + приложение    │              └──────┬───────┘
 │  игроков                 │                     │ webhook
 └───────┬──────────────────┘                     ▼
         │ supabase-js (REST/RPC, Auth)   ┌──────────────────────┐
         ▼                                │ Edge Functions (Deno) │
 ┌──────────────────────────┐  service    │  telegram-bot         │
 │ Supabase Postgres + RLS  │◄────────────│  send-game-reminder   │
 │  таблицы, RPC SECURITY   │   role      │  scheduled-tasks      │
 │  DEFINER, триггеры       │             │  receipt-file         │
 │  pg_cron (раз в минуту) ─┼────────────►└──────────┬───────────┘
 └──────────────────────────┘  net.http_post         │
                                                     ▼
                                        Telegram Bot API, OCR.space
```

- **Фронтенд** — одностраничное приложение, Vercel собирает `main`.
- **Админ** работает через Supabase Auth (email+пароль); RLS пускает
  любого `authenticated` ко всем таблицам, кроме журнала оценок.
- **Публичные экраны** ходят только в RPC `SECURITY DEFINER`, открытые
  роли `anon`; к таблицам `anon` доступа нет.
- **Бот и фоновые задачи** — edge-функции с `service_role`. pg_cron
  вызывает `scheduled-tasks` раз в минуту.
- База в Токио, пользователи в Бишкеке, поэтому интерфейс оптимистичный
  и держит кэш в `localStorage`.

## Стек

| Слой | Что |
| --- | --- |
| UI | React 19, TypeScript, Tailwind v4 (токены в CSS, без конфига), Radix, lucide-react, cva |
| Маршруты | React Router 6, страницы грузятся лениво (`React.lazy`) |
| Данные | TanStack Query 5 + persist в `localStorage`, supabase-js 2 |
| Сборка | Vite 5, pnpm |
| Тесты | vitest 2 + Testing Library (jsdom), SQL-тесты на временном Postgres 16 |
| Бэкенд | Supabase: Postgres, Auth, RLS, Storage, Edge Functions (Deno, grammY), pg_cron, Vault |
| Внешнее | Telegram Bot API, OCR.space, Vercel Analytics / Speed Insights |

## Папки

```
src/
  app/App.tsx            маршруты, провайдеры
  pages/                 экраны (по одному на маршрут) + их тесты
  components/
    ui/                  библиотека интерфейса — единственный источник элементов
    layout/              AppLayout, PublicLayout, вкладки, шапки
    skeletons/           скелетоны экранов и RouteFallback
    games/               игра: форма, команды, партии, табло вечера, отправка в чат
    games/detail/        экран игры как тап-лист (шапка, строки, деньги, панель)
    board/               Scoreboard
    players/, venues/, ratings/, receipts/, identity/
  queries/               хуки TanStack Query поверх сервисов, keys.ts — все ключи
  services/              доступ к Supabase (таблицы, RPC, функции)
  mocks/                 подмена services и lib/supabase для pnpm dev:mock
  lib/                   чистая логика: деньги, ростер, команды, табло, даты, числа
  types/                 database.ts (типы Supabase), domain.ts (типы и подписи)
  styles/global.css      токены и анимации
supabase/
  migrations/            вся схема по порядку
  functions/             edge-функции и _shared (общий код с тестами)
  tests/                 base_schema.sql + *.test.sql
scripts/                 скриншоты, UI-проверки, SQL-тесты, webhook, деплой функций
docs/                    документация (эта папка)
```

## Поток данных

```
страница ──► хук из queries/* ──► service из services/* ──► Supabase
   ▲                │
   └── кэш (qk.*) ◄─┘  setQueryData сразу, запрос в фоне
```

1. **Сервисы** (`src/services/*`) — единственное место, где вызывается
   supabase-js. Возвращают доменные типы из `src/types/domain.ts`.
2. **Хуки** (`src/queries/*`) оборачивают сервисы в `useQuery` /
   мутации. Ключи — только из `src/queries/keys.ts` (`qk`).
3. **Оптимистичные действия.** Нажатие сразу меняет кэш, запрос уходит в
   фоне, ошибка откатывает только своё поле и показывается у строки.
   После действия обновляется только свой ключ (`invalidateGame` — одна
   игра, списки помечаются устаревшими). Пример —
   `src/queries/gameQueries.ts`.
4. **Кэш на устройстве**: `localStorage` `vb-query-cache`, живёт сутки,
   сбрасывается с новой сборкой и при выходе; в мок-режиме не пишется.
5. **Чистая логика** вынесена в `src/lib/*` и покрыта юнит-тестами:
   `payments.ts` (деньги, «идут», долг), `roster.ts` (строки экрана игры),
   `teams.ts` (деление), `scoreboard.ts` и `scoreSaver.ts` (табло),
   `skills.ts`, `ratingWindow.ts`, `date.ts` (Бишкек), `number.ts`.

### Мок-режим

`pnpm dev:mock` — Vite с `--mode mock`. Список `mockAliases` в
`vite.config.ts` подменяет `@/lib/supabase` и `@/services/*` на
`src/mocks/*` (данные — `src/mocks/data.ts`). Поэтому импорты только
через `@/...`: относительный путь обходит подмену. Новый сервис требует
мок и строку в `mockAliases`. `?slow` в адресе держит загрузку вечно.

### Табло

`Scoreboard` + `src/lib/scoreboard.ts` + `scoreSaver.ts`. Счёт пишется
абсолютным значением через 400 мс после тапа, при ошибке — повтор раз в
3 с; копия в `localStorage` `vb-board-score:<roundId>` с флагом
`synced`. Публичный счёт опрашивается раз в 5 с (realtime не
используется).

### Подтверждение «Кто ты?»

Сайт создаёт вызов (`identity_start`), открывает
`t.me/<бот>?start=me_<challenge>`, бот спрашивает «Подтвердить вход как
<имя>?», сайт опрашивает `identity_status`. После «Да» устройство хранит
`vb-me` = `{playerId, secret}` на 90 дней; `submit_ratings` берёт
оценщика по секрету. Незавершённое — `vb-identity-pending` (10 минут).

## Ключи `localStorage`

| Ключ | Что |
| --- | --- |
| `vb-theme` | Тема `light`/`dark` |
| `vb-query-cache` | Кэш TanStack Query |
| `vb-me` | Подтверждённый игрок на устройстве |
| `vb-identity-pending` | Начатое подтверждение |
| `vb-board-score:<roundId>`, `vb-board-score:free` | Копия счёта табло |

## Edge-функции

| Функция | Вход | Что делает |
| --- | --- | --- |
| `telegram-bot` | Вебхук Telegram, заголовок `FUNCTION_SECRET` | `/start`, `/chatid`, «Иду / Не иду», подтверждение личности, чеки в личке |
| `send-game-reminder` | JWT админа | Ручные отправки: напоминание, составы, приглашение оценить, долги, изменения |
| `scheduled-tasks` | pg_cron, `x-cron-secret` | Перерисовка и открепление сообщений, приглашение и напоминание оценить, истечение вопросов по чекам |
| `receipt-file` | JWT админа | Отдаёт файл чека из Telegram по `file_id` |

Общий код — `supabase/functions/_shared/` (тексты сообщений, время игры,
OCR, сопоставление чеков с долгами, отправка в Telegram) с юнит-тестами,
которые гоняет `pnpm test`. Подробно — [TELEGRAM_BOT.md](TELEGRAM_BOT.md).

## Тесты и проверки

| Что | Команда | Где |
| --- | --- | --- |
| Юнит и компоненты | `pnpm test` | `src/**/*.test.ts(x)`, `supabase/functions/_shared/*.test.ts` |
| SQL | `pnpm test:sql` | `supabase/tests/*.test.sql` поверх `base_schema.sql` и всех миграций |
| Типы | `pnpm typecheck` | Фронтенд и функции (`tsconfig.functions.json`) |
| Линт, сборка | `pnpm lint`, `pnpm build` | — |
| Интерфейс | `node scripts/screenshots.mjs <маршрут>`, `node scripts/ui-checks.mjs` | Мок-режим, Playwright |

Тесты страниц рендерят через `renderWithQuery`
(`src/test/queryWrapper.tsx`). В jsdom нет `ResizeObserver` — для
графика «Рост» нужна заглушка.

## Окружение и деплой

- Фронтенд: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (publishable),
  `VITE_TELEGRAM_BOT_USERNAME`, необязательный `VITE_PUBLIC_APP_URL`.
  Vercel собирает каждый push в `main`.
- База и функции на проде меняются через коннектор Supabase и только
  после явного «да» владельца. Порядок, секреты функций и проверки — в
  разделе «Деплой» [CLAUDE.md](../CLAUDE.md) и в
  [TELEGRAM_BOT.md](TELEGRAM_BOT.md).
