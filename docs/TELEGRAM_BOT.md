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
| Secret | Needed | What |
|--------|--------|------|
| `TELEGRAM_BOT_TOKEN` | yes | From BotFather (alias: `BOT_TOKEN` also works) |
| `TELEGRAM_GROUP_CHAT_ID` | yes | From `/chatid` in the group |
| `PUBLIC_APP_URL` | yes | `https://voleyball-base.vercel.app` — links in messages. Without it reminders go without the 🔗 line, «Позвать оценить» is refused and `scheduled-tasks` skips rating invites/nudges (the rest still runs) |
| `FUNCTION_SECRET` | **recommended** | Random string (`openssl rand -hex 16`; Telegram allows only `A-Z a-z 0-9 _ -`) for webhook auth — **not** the bot token. Alias: `WEBHOOK_SECRET` |
| `OCR_SPACE_API_KEY` | recommended | Free key from [ocr.space](https://ocr.space/ocrapi) — reads amounts in payment receipts. Without it receipts go to the admin unread |
| `CRON_SECRET` | optional | When set, `scheduled-tasks` answers only calls with the header `x-cron-secret: <value>` (see «Scheduled tasks») |
| `TELEGRAM_BOT_USERNAME` | optional | The bot's @name without `@`. Fallback for the «💸 Отправить чек» button when Telegram `getMe` fails; without it such a redraw is retried a minute later instead of dropping the button |

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` are set automatically for Edge Functions.

The game reminder and the debts reminder are **manual** — sent from the admin
panel. What the bot does on its own is listed in «What happens automatically»
below.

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
3. Run (replace token and secret; `SUPABASE_PROJECT_REF` is the project id
   from `https://<id>.supabase.co`, here `bjyqdsyxjfjpknzjsvdp`):

```bash
TELEGRAM_BOT_TOKEN=your_token \
SUPABASE_PROJECT_REF=bjyqdsyxjfjpknzjsvdp \
FUNCTION_SECRET=your_random_secret \
node scripts/telegram-set-webhook.mjs
```

The script stops with a clear error if `TELEGRAM_BOT_TOKEN` or
`SUPABASE_PROJECT_REF` is missing.

Or open in browser (one line):

```
https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https://<PROJECT_REF>.supabase.co/functions/v1/telegram-bot&secret_token=<FUNCTION_SECRET>
```

### Option B — bot token in URL (simpler, less ideal)

Still accepted (also when `FUNCTION_SECRET` is set) because the live webhook
was registered this way, but each request logs a warning: the token ends up in
request logs. Prefer option A; once the webhook is re-registered, the token
branch in `isWebhookAuthorized` can be removed.

The `secret` query param must be **URL-encoded** (token contains `:`):

```
https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https%3A%2F%2F<PROJECT_REF>.supabase.co%2Ffunctions%2Fv1%2Ftelegram-bot%3Fsecret%3D<URL_ENCODED_BOT_TOKEN>
```

Easiest: run `TELEGRAM_BOT_TOKEN=xxx SUPABASE_PROJECT_REF=xxx node scripts/telegram-set-webhook.mjs` (encodes automatically).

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

It answers `{"ok": true}` when the bot token is set (`false` → add
`TELEGRAM_BOT_TOKEN` in Edge Function secrets). It deliberately says nothing
about how the webhook is protected.

## Troubleshooting

| Symptom | Fix |
|--------|-----|
| **“An error occurred”** when pressing Start | Webhook missing or wrong secret → step 5; run `getWebhookInfo` and check `last_error_message` |
| Log warns "webhook uses the bot token in the URL" | Works, but the token is logged: re-register the webhook with `FUNCTION_SECRET` (`secret_token`) |
| Nothing happens in group | **Private chat** + `/chatid`, or `/chatid@BotName` in group |
| `send-game-reminder` 503 | Set `TELEGRAM_BOT_TOKEN` + `TELEGRAM_GROUP_CHAT_ID` secrets |
| Health check `ok: false` | Add `TELEGRAM_BOT_TOKEN` in Edge Function secrets |
| `scheduled-tasks` 401 | `CRON_SECRET` is set but pg_cron sends no / another `x-cron-secret` header |

## 6. Use in the admin panel

On **Game detail** → «Напомнить» there are two variants (both **manual**,
with a preview before sending):

- **«Без QR»** — a text message.
- **«С QR для оплаты»** — the QR of the admin who sends it (from `/qr`, see
  below) as a photo, the text as its caption plus the line «Оплата по N сом»,
  and the extra button «💸 Отправить чек». If the full list does not fit the
  1024-character caption limit, the caption switches to counts
  («Идут: N из M», «Резерв: K», «Список — по ссылке 🔗»).

Both include the game name, date, time, venue, map link, players who are
going, the limit, and the reserve. Under the message there are buttons
**«✅ Иду»** and **«❌ Не иду»**:

- The bot finds the player by their Telegram user id, then by nick (and
  remembers the id). Someone unknown who taps «Иду» is added to the players
  list (name and nick from Telegram) and signed up; the admin sees them under
  «Новые из Telegram» and either confirms or merges a duplicate.
- «Иду» when the limit is full → the player goes to the reserve (queue by
  time). «Не иду» frees a place → the first in the reserve becomes «идёт» and
  the bot posts «@ник, освободилось место — ты в основном составе на
  <день> 🏐».
- If the player is already marked «Пришёл» / «Не пришёл», the bot changes
  nothing.
- The message is updated in place with the new list.

**One pinned message per game.** Sending the reminder again deletes the
previous one of that game, pins the new one silently and removes the
«бот закрепил сообщение» notice. If two admins send at the same moment, only
one message stays (the other is deleted, the admin app gets «только что
отправили»). A game that has already ended (e.g. «С QR» sent to collect money)
is sent but not pinned. Any change in the admin app (time, place,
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
There are no image secrets: the old `TELEGRAM_REMINDER_IMAGE_*` secrets are
no longer used and can be deleted.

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
«💸 Напоминание об оплате» and «@ник — 480 сом (9 дек)» per line, with the
button «💸 Отправить чек» under the last part.

`send-game-reminder` modes: none / `reminder`, `teams` (`team_ids`; empty or
missing = all teams), `rating`, `debts`, `change`. Any other `mode` → 400.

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
3. No debts → «У тебя нет долгов 👌», no OCR call. Otherwise OCR.space reads the text
   (photos: the largest size under 1 MB), amounts are picked from it.
4. Amount fits a debt (within 1 сом; the per-person price rounded up also
   counts): one past debt → all past debts (2+) → one future game. Fits →
   marked paid at once (`bank_transfer`, note «Чек в Telegram»), the bot
   replies what it marked. Otherwise the bot asks «За что оплата?» with
   buttons: one per game (only the first 6 games), «Все сразу — N сом»
   (when there are 2+ debts), «За другого игрока», «Сумма не та». Less than the
   debt → recorded as a partial payment only after the player picks.
   «За другого» / «Сумма не та» / no amount / no answer in 24 h → admin.
5. Admin review: home banner «Чеки на проверку: N» → `/receipts`. There the
   admin sees the receipt, binds an unknown sender to a player, marks debts
   paid or dismisses. The participant sheet shows «Чек» for paid shares.

The admin app shows receipt files through `receipt-file` (JWT): it downloads
the file from Telegram by `file_id`; if Telegram no longer has it, it answers
410 «Чек больше недоступен в Telegram».

## What happens automatically

Everything else is sent only by an admin. On its own the bot:

1. **Rating invite** — 30 minutes after a game ends (end time, or start + 2 h;
   a game without a time waits for one) → «Оценим игру» with the link, if
   someone is marked «Пришёл» and the invite wasn't sent manually. Only between
   10:00 and 22:00 Bishkek time (the guard lives in the SQL claim
   `claim_rating_invites`, migration `20261222000000_audit_fixes.sql`): a late
   game gets its invite the next morning.
2. **Nudge** — next day, 10:00–22:00 Bishkek and at least 2 h after the
   invite → «Ещё не оценили игру …» with those who came but haven't rated.
   If everyone rated, nothing is sent.
3. **Pinned reminder redraw** — every minute, for games changed since the last
   run (players, time, place, cost, cancellation).
4. **Unpin** — every minute, finished and cancelled games.
5. **Receipt expiry** — a receipt question («За что оплата?») unanswered for
   24 h goes to the admin; the bot removes the buttons and tells the player
   «Не дождался ответа — передал чек админу 👀».
6. **Place freed** — right after someone taps «Не иду» under the reminder and
   the first in the reserve moves up: «@ник, освободилось место — ты в
   основном составе на …» (posted by `telegram-bot`, not by the schedule).
7. **Receipts in DM** — answers to receipts as described above; any other
   message in a private chat (text, sticker, voice, …) gets «Я принимаю
   только чеки: пришли фото, скриншот или PDF 🧾».

## Scheduled tasks

Items 1–5 are done by `scheduled-tasks` (no JWT, idempotent: each game is
claimed in the database before sending). Steps run independently: if one
fails, the others still run and the function answers 500 with `errors`.
Missing `PUBLIC_APP_URL` skips only invites and nudges. A Telegram error that
will not pass by itself (bot kicked, no rights, chat not found, message can't
be edited) is logged once and not retried every minute; flood limits (429),
Telegram 5xx and network errors are retried on the next run.

Run it **every minute** with pg_cron (SQL editor, once, on the project).

**Optional `CRON_SECRET`** (recommended): without it anyone who knows the URL
can trigger a run (harmless, it only does what is due, but noisy). To lock it:

1. Generate a value: `openssl rand -hex 16`.
2. Update the pg_cron job first (command below, with the header), then add the
   secret `CRON_SECRET=<that value>` in Supabase → Edge Functions → Secrets.
   Until the secret is set the header is simply ignored, so this order never
   breaks the schedule.

```sql
select cron.schedule(
  'scheduled-tasks',
  '* * * * *',
  $$select net.http_post(
      url := 'https://<PROJECT_REF>.supabase.co/functions/v1/scheduled-tasks',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', '<CRON_SECRET>'
      ),
      body := '{}'::jsonb
    )$$
);
-- cron.schedule with an existing name replaces the job's command.
-- Without CRON_SECRET drop the 'x-cron-secret' pair.
-- check: select * from cron.job; select * from cron.job_run_details order by start_time desc limit 5;
--        select status_code, content from net._http_response order by created desc limit 5;
-- stop:  select cron.unschedule('scheduled-tasks');
```

The secret then lives in `cron.job` on the project (not in the repository) —
never commit it.

## Functions

| Function | Auth | Purpose |
|----------|------|---------|
| `telegram-bot` | Webhook secret (`FUNCTION_SECRET`; bot token in URL only without it) | `/start`, `/chatid`, «Иду / Не иду» buttons, payment receipts in DM |
| `send-game-reminder` | User JWT | Manual send from admin UI: reminder, teams, rating, debts, change |
| `scheduled-tasks` | none, or `x-cron-secret` when `CRON_SECRET` is set | Pinned reminder refresh/unpin, rating invite + nudge, receipt question expiry, called by pg_cron every minute |
| `receipt-file` | User JWT | Receipt file from Telegram for the admin app |

Shared code lives in `supabase/functions/_shared/`.
