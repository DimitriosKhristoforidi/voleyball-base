# Telegram bot setup

The app uses [grammY](https://grammy.dev) on **Supabase Edge Functions** to post game reminders to your volleyball group.

## 1. Create the bot

1. Open [@BotFather](https://t.me/BotFather) in Telegram.
2. Send `/newbot`, follow prompts, copy the **bot token**.

## 2. Get the group Chat ID (`/chatid`)

**Easiest:** open a **private chat** with your bot (not the group) and send `/chatid`. The bot always sees commands there.

**In a group**, Telegram often hides commands from bots unless:

- You use `/chatid@YourBotUsername` (replace with your bot’s username from BotFather), **or**
- The bot is a **group admin**, **or**
- You disable privacy: BotFather → `/setprivacy` → your bot → **Disable** → remove bot from group and add it again.

Then send `/chatid` or `/chatid@YourBotUsername` in the group.

Copy the Chat ID (often negative, e.g. `-1001234567890`) into `TELEGRAM_GROUP_CHAT_ID`.

## 3. Supabase secrets

In [Supabase Dashboard](https://supabase.com/dashboard) → Project → **Edge Functions** → **Secrets**, add:

| Secret | Example |
|--------|---------|
| `TELEGRAM_BOT_TOKEN` | From BotFather (alias: `BOT_TOKEN` also works) |
| `FUNCTION_SECRET` | **Recommended:** random string (e.g. `openssl rand -hex 16`) for webhook auth — **not** the bot token |
| `WEBHOOK_SECRET` | Alias for `FUNCTION_SECRET` |
| `TELEGRAM_GROUP_CHAT_ID` | From `/chatid` in the group |
| `PUBLIC_APP_URL` | `https://your-app.vercel.app` (for links in messages) |
| `OCR_SPACE_API_KEY` | Free key from [ocr.space](https://ocr.space/ocrapi) — reads amounts in payment receipts. Without it receipts go to the admin unread |

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are set automatically for Edge Functions.

The game reminder is **manual** — sent from the admin panel. Only the
post-game rating invite and the next-morning nudge are automatic (see
«Scheduled tasks» below).

## 4. Deploy Edge Functions

```bash
supabase link --project-ref <your-project-ref>
supabase secrets set TELEGRAM_BOT_TOKEN=... TELEGRAM_GROUP_CHAT_ID=... PUBLIC_APP_URL=...
supabase functions deploy send-game-reminder --use-api
supabase functions deploy telegram-bot --use-api --no-verify-jwt
supabase functions deploy scheduled-tasks --use-api --no-verify-jwt
supabase functions deploy receipt-file --use-api
# or, without the Supabase CLI:
SUPABASE_ACCESS_TOKEN=... pnpm deploy:functions
```

From a cloud Claude chat there is no token: Claude deploys through the Supabase
plugin (`deploy_edge_function`), see `CLAUDE.md` → «Деплой».

## 5. Register the webhook (required — without this, Start shows “An error occurred”)

### Option A — recommended (`FUNCTION_SECRET`)

1. Generate a secret: `openssl rand -hex 16`
2. Add to Supabase secrets: `FUNCTION_SECRET=<that value>` (same value everywhere)
3. Run (replace token and secret):

```bash
TELEGRAM_BOT_TOKEN=your_token \
FUNCTION_SECRET=your_random_secret \
node scripts/telegram-set-webhook.mjs
```

Or open in browser (one line):

```
https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https://<PROJECT_REF>.supabase.co/functions/v1/telegram-bot&secret_token=<FUNCTION_SECRET>
```

### Option B — bot token in URL (simpler, less ideal)

**Do not** set `FUNCTION_SECRET` / `WEBHOOK_SECRET` unless you use the same value in the webhook URL.

The `secret` query param must be **URL-encoded** (token contains `:`):

```
https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https%3A%2F%2F<PROJECT_REF>.supabase.co%2Ffunctions%2Fv1%2Ftelegram-bot%3Fsecret%3D<URL_ENCODED_BOT_TOKEN>
```

Easiest: run `TELEGRAM_BOT_TOKEN=xxx node scripts/telegram-set-webhook.mjs` (encodes automatically).

### Verify

```
https://api.telegram.org/bot<BOT_TOKEN>/getWebhookInfo
```

Look at `url`, `last_error_message`, and `pending_update_count`.
`allowed_updates` must be empty (= all) or include `callback_query`, otherwise
the «Иду / Не иду» buttons do nothing. `scripts/telegram-set-webhook.mjs`
sets `["message", "callback_query"]`. Then open the bot in Telegram and tap **Start** again.

Quick health check (no Telegram): open in browser:

```
https://<PROJECT_REF>.supabase.co/functions/v1/telegram-bot
```

If `bot_token_set` is `false`, add `TELEGRAM_BOT_TOKEN` in Edge Function secrets and redeploy.

## Troubleshooting

| Symptom | Fix |
|--------|-----|
| **“An error occurred”** when pressing Start | Webhook missing or wrong secret → step 5; run `getWebhookInfo` and check `last_error_message` |
| `FUNCTION_SECRET` set but webhook uses bot token only | Add same `FUNCTION_SECRET` via `secret_token` in setWebhook, or remove `FUNCTION_SECRET` from Supabase |
| Nothing happens in group | **Private chat** + `/chatid`, or `/chatid@BotName` in group |
| `send-game-reminder` 503 | Set `TELEGRAM_BOT_TOKEN` + `TELEGRAM_GROUP_CHAT_ID` secrets |
| Health check `bot_token_set: false` | Add `TELEGRAM_BOT_TOKEN` in Edge Function secrets |

## 6. Use in the admin panel

On **Game detail** there are two buttons (both **manual**):

- **«Напоминание (текст)»** — text only
- **«Напоминание (с картинкой)»** — photo from Storage + caption + «Оплата по N» line (requires image secrets below)

Both include the game name, date, time, venue, map link, players who are
going, the limit, and the reserve. Under the message there are buttons
**«✅ Иду»** and **«❌ Не иду»**:

- The bot finds the player by their Telegram user id, then by nick (and
  remembers the id). Someone unknown who taps «Иду» is added to the players
  list (name and nick from Telegram) and signed up; the admin sees them under
  «Новые из Telegram» and either confirms or merges a duplicate.
- «Иду» when the limit is full → the player goes to the reserve (queue by
  time). «Не иду» frees a place → the first in the reserve becomes «идёт» and
  the bot posts «@ник, место освободилось — ты в игре!».
- If the player is already marked «Пришёл» / «Не пришёл», the bot changes
  nothing.
- The message is updated in place with the new list.

**One pinned message per game.** Sending the reminder again deletes the
previous one of that game, pins the new one silently and removes the
«бот закрепил сообщение» notice. Any change in the admin app (time, place,
cost, players, reserve, cancellation) redraws the pinned message within a
minute (`scheduled-tasks`). A cancelled game shows «⚠️ Игра отменена» without
buttons; cancelled and finished games are unpinned automatically.
The bot must be a **group admin** with «Pin messages» and «Delete messages»;
without them the reminder is still sent and the admin app says what to grant.

A game may have no time yet («время уточняется»): the message says
«время уточним», sign-up stays open until the end of the game day, and the
rating invite waits until a time is set. After changing date, time or place
(or cancelling) the admin app offers «Сообщить в чат?» — a short reply to the
pinned message; it is sent only if the admin confirms.

### Payment QR («С QR»)

Each admin keeps their own QR: menu → «Мой QR-код» (`/qr`). The file goes to
the public bucket `payment-qr` into the folder `<user id>/`; the row is in
`admin_payment_qr` (RLS: only your own). The reminder «С QR» sends the QR of
the admin who presses the button; without one the app asks to add it first.
The old `TELEGRAM_REMINDER_IMAGE_*` secrets are no longer used.

You decide when to send the reminder from the admin panel.

### Post-game rating invite

Game screen → «⋯» → «Позвать оценить» sends a message with the link to
`/games/<id>/rate` and to `/stats` (`send-game-reminder` with
`mode: "rating"`). Requires the `PUBLIC_APP_URL` secret and at least one
participant marked «Пришёл». Available from game day until two days after.

### Debts reminder

Game «⋯» → «Напомнить об оплате», or «Кто должен» → «Напомнить» on the home
screen. The admin app computes who owes what (same numbers as on screen),
shows a preview and sends `send-game-reminder` with
`{ mode: "debts", items: [{ participant_id, amount }] }`. The message is
«@ник — 480 сом (9 дек)» per line.

### Payment receipts (bot DM)

A player sends the bot, **in a private chat**, a photo, screenshot or PDF
(jpeg/png/pdf) of a transfer. Nothing is posted in the group. The button
«💸 Отправить чек» (`https://t.me/<bot>?start=pay`) sits under the debts
reminder and under the pinned reminder sent «С QR»; `/start pay` explains
what to send.

1. The sender is found by Telegram id, then by nick (as for «Иду»). Unknown
   sender → admin review.
2. The receipt row goes to `payment_receipts`; the file stays in Telegram
   (only `file_id` is kept — no Storage use). The same picture sent again
   (`file_unique_id`) → review «Этот чек уже присылали».
3. No debts → «Долгов нет», no OCR call. Otherwise OCR.space reads the text
   (photos: the largest size under 1 MB), amounts are picked from it.
4. Amount fits a debt (within 1 сом; the per-person price rounded up also
   counts): one past debt → all past debts (2+) → one future game. Fits →
   marked paid at once (`bank_transfer`, note «Чек в Telegram»), the bot
   replies what it marked. Otherwise the bot asks «За что оплата?» with
   buttons (games, «Все», «За другого игрока», «Сумма не та»). Less than the
   debt → recorded as a partial payment only after the player picks.
   «За другого» / «Сумма не та» / no amount / no answer in 24 h → admin.
5. Admin review: home banner «Чеки на проверку: N» → `/receipts`. There the
   admin sees the receipt, binds an unknown sender to a player, marks debts
   paid or dismisses. The participant sheet shows «Чек» for paid shares.

The admin app shows receipt files through `receipt-file` (JWT): it downloads
the file from Telegram by `file_id`; if Telegram no longer has it, it answers
410 «Чек больше недоступен в Telegram».

## Scheduled tasks (automatic rating invite + nudge)

`scheduled-tasks` (no JWT, idempotent: each game is claimed in the database
before sending) does two things on every call:

1. 30 minutes after a game ends (end time, or start + 2 h) → «Оценим игру»
   with the link, if someone is marked «Пришёл» and the invite wasn't sent
   manually.
2. Next day from 10:00 (Bishkek) → «Ещё не оценили игру …» with the list of
   those who came but haven't rated. If everyone rated, nothing is sent.

It also redraws outdated pinned reminders, unpins finished/cancelled
games, and hands receipts whose question went unanswered for 24 h to the
admin (the bot removes the buttons and tells the player). Run it **every minute** with pg_cron (SQL editor, once, on the project):

```sql
select cron.schedule(
  'scheduled-tasks',
  '* * * * *',
  $$select net.http_post(
      url := 'https://<PROJECT_REF>.supabase.co/functions/v1/scheduled-tasks',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{}'::jsonb
    )$$
);
-- check: select * from cron.job; select * from cron.job_run_details order by start_time desc limit 5;
-- stop:  select cron.unschedule('scheduled-tasks');
-- change: select cron.alter_job((select jobid from cron.job where jobname = 'scheduled-tasks'), schedule := '* * * * *');
```

## Functions

| Function | Auth | Purpose |
|----------|------|---------|
| `telegram-bot` | Webhook secret | `/start`, `/chatid`, «Иду / Не иду» buttons, payment receipts in DM |
| `send-game-reminder` | User JWT | Manual send from admin UI: reminder, teams, rating, debts |
| `scheduled-tasks` | none (idempotent) | Pinned reminder refresh/unpin, rating invite + nudge, receipt question expiry, called by pg_cron every minute |
| `receipt-file` | User JWT | Receipt file from Telegram for the admin app |

Shared code lives in `supabase/functions/_shared/`.
