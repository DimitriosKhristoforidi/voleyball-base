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
| `TELEGRAM_REMINDER_IMAGE_BUCKET` | Storage bucket name (default: `Image`) |
| `TELEGRAM_REMINDER_IMAGE_PATH` | File path in bucket, e.g. `photo_2026-06-04 22.21.47.jpeg` |
| `TELEGRAM_REMINDER_IMAGE_URL` | Optional: full public URL instead of bucket + path |
| `TELEGRAM_REMINDER_IMAGE_SIGNED` | Set to `true` if the bucket is **not** public (uses signed URL) |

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
# or, without the Supabase CLI:
SUPABASE_ACCESS_TOKEN=... pnpm deploy:functions
```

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

Your project already has a public bucket `Image` with an uploaded photo — set:

```
TELEGRAM_REMINDER_IMAGE_BUCKET=Image
TELEGRAM_REMINDER_IMAGE_PATH=photo_2026-06-04 22.21.47.jpeg
```

(Use the exact file name from Storage → Buckets → Image.)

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

## Scheduled tasks (automatic rating invite + nudge)

`scheduled-tasks` (no JWT, idempotent: each game is claimed in the database
before sending) does two things on every call:

1. 30 minutes after a game ends (end time, or start + 2 h) → «Оценим игру»
   with the link, if someone is marked «Пришёл» and the invite wasn't sent
   manually.
2. Next day from 10:00 (Bishkek) → «Ещё не оценили игру …» with the list of
   those who came but haven't rated. If everyone rated, nothing is sent.

It also redraws outdated pinned reminders and unpins finished/cancelled
games. Run it **every minute** with pg_cron (SQL editor, once, on the project):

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
| `telegram-bot` | Webhook secret | `/start`, `/chatid`, «Иду / Не иду» buttons |
| `send-game-reminder` | User JWT | Manual send from admin UI: reminder, teams, rating, debts |
| `scheduled-tasks` | none (idempotent) | Pinned reminder refresh/unpin, rating invite + nudge, called by pg_cron every minute |

Shared code lives in `supabase/functions/_shared/`.
