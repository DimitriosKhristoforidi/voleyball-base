# Бот, резерв, автоприглашения, долги, рост, иконка — план

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** см. спеку. **Spec:** [../specs/2026-12-09-bot-and-extras-design.md](../specs/2026-12-09-bot-and-extras-design.md)

**Architecture:** логика записи и «что пора отправить» — в SQL-функциях (атомарно, тестируется `pnpm test:sql`); edge-функции только шлют в Telegram. Тексты сообщений — общие чистые функции с Deno-тестами.

## Global Constraints
- DEFINER-функции: `set search_path = public, pg_temp`; служебные — только `service_role`.
- «Идут» = все участники, кроме `cancelled`, `absent`, `waitlist` (как «Идут N» в админке). Лимит считается по ним. *(Уточнение спеки: в приложении `invited` тоже «идёт».)*
- Резерв (`waitlist`) не платит и не входит в «Идут», «Кто должен», публичный список «Кто идёт».
- Время игр — местное (Asia/Bishkek).

## Review Focus
1. Двое одновременно жмут «Иду» на последнее место → один в составе, второй в резерве (блокировка игры).
2. Игра заканчивается после полуночи (`end_time < start_time`) → приглашение не уходит на сутки раньше.
3. Повторный вызов cron во время отправки → нет дубля (застолбили до отправки; при ошибке отправки — снять отметку).
4. Нажал «Не иду» игрок, которого нет в игре → запись `cancelled`, резерв не поднимается.
5. Ник в базе с `@` или в другом регистре → игрок находится.

### Task 1: База (`20261212000000_waitlist_status.sql`, `20261212000100_bot_features.sql`)
- enum `participant_status` + `waitlist`; `game_participants.waitlisted_at timestamptz`.
- `games.rating_invite_sent_at`, `games.rating_nudge_sent_at`.
- `telegram_rsvp(p_game_id uuid, p_username text, p_going boolean) returns json` — по спеке; Review Focus 1, 4, 5.
- `claim_rating_invites() returns setof uuid`, `claim_rating_nudges() returns setof uuid` — ставят отметку и возвращают id; `release_rating_claim(p_game_id uuid, p_kind text)` — снять при ошибке. Review Focus 2, 3.
- `get_public_game`: `players` без `cancelled/absent/waitlist`, новое поле `reserve`.
- `get_public_player`: поле `history` (месяц по дате игры, 12 мес., без отменённых игр).
- `notify_new_user_webhook`: `pg_temp`, если функция есть.
- SQL-тесты `supabase/tests/bot.test.sql`.

### Task 2: Edge-функции
- Общий код `supabase/functions/_shared/` (перенос `telegram-message`, `game-data`, `rating-window`, добавить `rsvp-keyboard`, `debts-message`, `nudge-message`); deploy-скрипт собирает `_shared` в каждую функцию.
- `telegram-bot`: обработка `callback_query` `rsvp:*`.
- `send-game-reminder`: кнопки под напоминанием, режим `debts`, «Позвать оценить» ставит `rating_invite_sent_at`.
- `scheduled-tasks`: приглашения и напоминания об оценке.
- Deno-тесты сообщений.

### Task 3: Админка
- Статус «В резерве» (типы, подписи, фильтры, оплата, моки).
- «Напомнить должникам» в меню игры и на главной (превью → отправка).
- Публичная игра: блок «Резерв».
- `/stats/:id`: блок «Рост» (SVG-линия).
- PWA: manifest, иконки, мета-теги.

### Task 4: Выкатка и память
- Docs: `TELEGRAM_BOT.md` (cron, вебхук), CLAUDE.md, PROJECT_LOG.
- После «да»: миграции, деплой функций, cron, проверка вебхука, влить в main.
