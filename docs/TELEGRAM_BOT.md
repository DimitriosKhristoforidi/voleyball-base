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

| Secret | Needed | What |
|--------|--------|------|
| `TELEGRAM_BOT_TOKEN` | yes | From BotFather (alias: `BOT_TOKEN` also works) |
| `TELEGRAM_GROUP_CHAT_ID` | yes | From `/chatid` in the group |
| `PUBLIC_APP_URL` | yes | `https://voleyball-base.vercel.app` — links in messages. Without it reminders go without the 🔗 line, «Позвать оценить» is refused and `scheduled-tasks` skips rating invites/nudges (the rest still runs) |
| `FUNCTION_SECRET` | **yes** | Random string (`openssl rand -hex 16`; Telegram allows only `A-Z a-z 0-9 _ -`) for webhook auth — **not** the bot token. Alias: `WEBHOOK_SECRET` |
| `OCR_SPACE_API_KEY` | recommended | Free key from [ocr.space](https://ocr.space/ocrapi) — reads amounts in payment receipts. Without it receipts go to the admin unread |
| `CRON_SECRET` | set on prod | When set, `scheduled-tasks` answers only calls with the header `x-cron-secret: <value>`. The same value lives in Vault as `cron_secret`, the pg_cron job reads it from there (see «Scheduled tasks») |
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

### With `FUNCTION_SECRET` (the only way)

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

The script stops with a clear error if `TELEGRAM_BOT_TOKEN`,
`FUNCTION_SECRET` or `SUPABASE_PROJECT_REF` is missing.

Or open in browser (one line):

```
https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https://<PROJECT_REF>.supabase.co/functions/v1/telegram-bot&secret_token=<FUNCTION_SECRET>&allowed_updates=["message","callback_query"]
```

The answer must be `{"ok":true,"result":true,"description":"Webhook was set"}`.
A `404 Not Found` means the token in the link is wrong (angle brackets left,
`bot` prefix missing, old token): check it with `.../bot<BOT_TOKEN>/getMe`.

The bot token in the webhook URL is **not accepted** (it ended up in request
logs; removed 2026-12-13). `FUNCTION_SECRET` is required: without it every
update gets 401.

### Changing the bot token or the secret

Nothing else depends on the token: the bot keeps its name, group, admin
rights, pinned messages and stored receipts (`file_id` belongs to the bot, not
to the token). The bot is silent between steps 1 and 3 — not during a game.

1. @BotFather → `/mybots` → the bot → API Token → **Revoke current token**.
2. Supabase → Edge Functions → Secrets: new `TELEGRAM_BOT_TOKEN`; set
   `FUNCTION_SECRET` too if its value is not known (Supabase does not show it).
3. Open the `setWebhook` link above with the new token and the secret.
4. Write to the bot; the `telegram-bot` request log should show 200 and no
   `?secret=` in the URL.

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
| Every update 401 «unauthorized» | `FUNCTION_SECRET` missing in Secrets, or differs from `secret_token` given to `setWebhook`: set both to the same value |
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

### Подтверждение на сайте («Кто ты?»)

Сайт открывает `t.me/<бот>?start=me_<challenge>`. Подтверждение идёт
**только в личке**: в группе `/start me_…` получает обычное приветствие. Бот
сверяет Telegram с игроком (RPC
`telegram_check_identity`) и спрашивает «Подтвердить вход на сайте как …?» с
кнопками «Да, это я» (`me_yes:<challenge>`) и «Нет» (`me_no:<challenge>`;
`telegram_answer_identity`). Ссылка живёт 10 минут и одноразовая. Чужой
профиль, устаревшая ссылка и сбой RPC получают короткий ответ в личку.
Тексты — `supabase/functions/_shared/identity-messages.ts`.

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

**`CRON_SECRET`** (set on prod since 2026-12-13): without it anyone who knows
the URL can trigger a run (harmless, it only does what is due, but noisy). The
value lives in two places that must match: Vault (`cron_secret`, read by the
pg_cron job at each run) and the function's `CRON_SECRET`. To set or change it:

1. Generate a value: `openssl rand -hex 16`.
2. Supabase → Project Settings → Vault: add or edit `cron_secret`.
3. Make sure the pg_cron job reads it (command below; on prod it already does).
4. Only then set `CRON_SECRET` in Supabase → Edge Functions → Secrets.
   While `CRON_SECRET` is unset the header is ignored, so this order never
   breaks the schedule. Changing an existing value: expect up to a minute of
   401 between steps 2 and 4.
5. Check: `select status_code from net._http_response order by id desc limit 3;`
   → 200.

```sql
select cron.schedule(
  'scheduled-tasks',
  '* * * * *',
  $$select net.http_post(
      url := 'https://<PROJECT_REF>.supabase.co/functions/v1/scheduled-tasks',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
      ),
      body := '{}'::jsonb
    )$$
);
-- cron.schedule with an existing name replaces the job's command.
-- Put the same value as CRON_SECRET into Vault first (Project Settings →
-- Vault, name cron_secret); the job reads it at each run.
-- check: select * from cron.job; select * from cron.job_run_details order by start_time desc limit 5;
--        select status_code, content from net._http_response order by created desc limit 5;
-- stop:  select cron.unschedule('scheduled-tasks');
```

The secret lives only in Vault and in the function's Secrets, not in
`cron.job` and not in the repository.

## Functions

| Function | Auth | Purpose |
|----------|------|---------|
| `telegram-bot` | Webhook secret `FUNCTION_SECRET` (header from Telegram); the bot token is never accepted | `/start`, `/chatid`, «Иду / Не иду» buttons, payment receipts in DM |
| `send-game-reminder` | User JWT | Manual send from admin UI: reminder, teams, rating, debts, change |
| `scheduled-tasks` | `x-cron-secret` = `CRON_SECRET` (from Vault `cron_secret` via pg_cron) | Pinned reminder refresh/unpin, rating invite + nudge, receipt question expiry, called by pg_cron every minute |
| `receipt-file` | User JWT | Receipt file from Telegram for the admin app |

Shared code lives in `supabase/functions/_shared/`.
