# Подтверждение «Кто ты?» через Telegram — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** игрок подтверждает «это я» через бота (ссылка → Start → «Да, это я»), а сервер принимает оценку только с подтверждённым токеном устройства.

**Architecture:** таблица `player_identity_tokens` + RPC (`identity_*` для сайта, `telegram_*_identity` для бота). Сайт создаёт одноразовый challenge, открывает `t.me/<бот>?start=me_<challenge>`, опрашивает статус; бот сверяет Telegram с игроком, спрашивает «Это ты?» и подтверждает. Устройство хранит `{playerId, secret}`; `submit_ratings` определяет оценщика по секрету.

**Tech Stack:** Postgres 16 (plpgsql), Supabase Edge Functions (Deno, grammY), React 19 + TS, TanStack Query, vitest 2.

**Spec:** `docs/superpowers/specs/2026-12-13-telegram-identity-confirm-design.md`

## Global Constraints

- Все `security definer` функции — с `set search_path = public, pg_temp` (SQL-тест проверяет).
- RPC для сайта — `grant execute … to anon, authenticated`; RPC для бота — только `service_role` (`revoke all … from public, anon, authenticated`).
- Ссылка (challenge) живёт 10 минут, одноразовая; подтверждённый токен — 90 дней с подтверждения.
- Не больше 20 новых ссылок на игрока за 10 минут.
- Start-параметр Telegram: только `[A-Za-z0-9_-]`, ≤ 64 символов; `callback_data` ≤ 64 байт.
- Бот пишет о подтверждении только в личку, никогда в группу.
- UI только из `@/components/ui`, иконки — `lucide-react`, без эмодзи (эмодзи можно только в текстах бота); несколько кнопок — `ButtonStack`; загрузка — скелетон, крутилка только в кнопке.
- Импорт сервисов только через `@/services/...`; новому сервису — мок и строка в `mockAliases`.
- Интерфейс и тексты — по-русски. Коммиты без строк `Co-Authored-By`/`Claude-Session`.
- Перед «готово»: `pnpm typecheck && pnpm test && pnpm test:sql && pnpm lint`.
- На прод (миграция, `telegram-bot`) — только после отдельного «да» владельца; не входит в этот план.

## Review Focus

1. Игрок ушёл в Telegram и вернулся: на iPhone таймеры во вкладке спят — при `visibilitychange` → видно, статус проверяется сразу (тест в Task 4).
2. Сбой сети во время опроса — опрос продолжается молча, без баннера ошибки, пока не придёт ответ (Task 4).
3. Игрока объединили/удалили после подтверждения — `identity_check` даёт `null`, устройство забывает его и показывает «Кто ты?» (Task 1 SQL, Task 6).
4. `VITE_TELEGRAM_BOT_USERNAME` не задан — кнопки со ссылкой `t.me/undefined` нет, вместо неё текст «Подтверждение временно недоступно» (Task 4).
5. Два устройства одного игрока подтверждены независимо; «Это не я» на одном не гасит другое (Task 1 SQL).

---

### Task 1: База — токены и RPC

**Files:**
- Create: `supabase/migrations/20261224000000_identity_tokens.sql`
- Create: `supabase/tests/identity.test.sql`
- Modify: `supabase/tests/ratings.test.sql` (вызовы `submit_ratings` → через токен)

**Interfaces:**
- Produces (все возвращают `json`):
  - `identity_start(p_player_id uuid)` → `{result:'ok', challenge text, secret text}` | `{result:'not_found'}` | `{result:'no_telegram'}` | `{result:'too_many'}`
  - `identity_status(p_challenge text, p_secret text)` → `{status:'pending'|'confirmed'|'declined'|'expired', player_id?, reject_reason?:'not_yours'|'linked_to_other', other_player_name?}`
  - `identity_check(p_secret text)` → `{player_id uuid}` | `null`
  - `identity_forget(p_secret text)` → `void`
  - `telegram_check_identity(p_challenge text, p_user_id bigint, p_username text)` → `{result:'ask', player_name}` | `{result:'not_yours'}` | `{result:'linked_to_other', other_player_name}` | `{result:'expired'}`
  - `telegram_answer_identity(p_challenge text, p_user_id bigint, p_yes boolean)` → `{result:'confirmed', player_name}` | `{result:'declined'}` | `{result:'linked_to_other', other_player_name}` | `{result:'expired'}`
  - `submit_ratings(p_game_id uuid, p_secret text, p_ratings jsonb)` — как сейчас, оценщик из токена; ошибка `invalid_identity`.
  - `submit_ratings(p_game_id uuid, p_rater_id uuid, p_ratings jsonb)` — заглушка, всегда `raise exception 'update_required'`.

Таблица `player_identity_tokens`: `id uuid pk default gen_random_uuid()`, `player_id uuid not null references players on delete cascade`, `challenge text not null unique`, `secret_hash text not null unique`, `status text not null default 'pending' check (status in ('pending','confirmed','declined'))`, `asked_user_id bigint`, `reject_reason text`, `other_player_name text`, `created_at timestamptz default now()`, `confirmed_at timestamptz`, `expires_at timestamptz not null`. RLS on, без политик; `revoke all` от `anon, authenticated`.

Генерация: `challenge` и `secret` — base64url без `=` из `uuid_send(gen_random_uuid())` (challenge — один uuid, 22 символа; secret — два uuid подряд). Хэш: `encode(sha256(convert_to(secret,'UTF8')),'hex')`.

Сверка в `telegram_check_identity` (строка pending и не просрочена, иначе `expired`):
1. Есть другой игрок `Q ≠ P` с `telegram_user_id = p_user_id` → `linked_to_other(Q.full_name)`.
2. `P.telegram_user_id` не null → совпадение iff `= p_user_id`.
3. Иначе ник `P` непустой и `lower(ltrim(btrim(P.telegram_username),'@')) = lower(ltrim(btrim(p_username),'@'))`.
4. Иначе `not_yours`.
Отказ пишет `reject_reason`/`other_player_name`, строка остаётся `pending`. Совпадение пишет `asked_user_id = p_user_id`, очищает `reject_reason`.

`telegram_answer_identity`: строка pending, не просрочена, `asked_user_id = p_user_id`, иначе `expired`. `p_yes=false` → `declined`. `p_yes=true` → если у `P` нет id: при наличии другого игрока с этим id → `linked_to_other` (строка остаётся pending), иначе `update players set telegram_user_id`; строка `confirmed`, `confirmed_at = now()`, `expires_at = now() + 90 days`.

`identity_start` удаляет строки с `expires_at < now() - interval '1 day'`. Игрок должен существовать; активность и `pending_review` не проверяем.

- [ ] **Step 1: Написать `supabase/tests/identity.test.sql`** в стиле `newcomers.test.sql` (`begin; … rollback`, `\echo`, `do $$ … assert`). Блоки (имена — в `\echo`):
  - `start: no_telegram` — игрок без id и ника → `no_telegram`; несуществующий → `not_found`.
  - `start: too_many` — 20 вызовов ок, 21-й → `too_many`.
  - `by id: ask → yes → confirmed` — `status` = `confirmed`, `player_id` совпадает, `identity_check(secret)->>'player_id'` совпадает, `expires_at` ≈ now()+90d.
  - `by nick: id saved only after yes` — после `ask` у игрока `telegram_user_id is null`, после `yes` = id; ник `@AnYa` против `anya` совпадает.
  - `not_yours keeps link` — чужой id → `not_yours`, `identity_status` даёт `pending` + `reject_reason='not_yours'`; затем правильный id → `ask` → `yes` → `confirmed`.
  - `linked_to_other` — id привязан к другому игроку → `linked_to_other` с его именем.
  - `answer from other user` — `ask` для 501, `answer(…, 502, true)` → `expired`, строка pending.
  - `no` → `declined`; повторный `check`/`answer` → `expired`.
  - `expired challenge` — `expires_at` в прошлом → `check` → `expired`, `status` → `expired`.
  - `wrong secret` — `identity_status(challenge, 'x')` → `expired`; `identity_check('x')` → null.
  - `two devices` — два подтверждённых токена, `identity_forget` одного → другой жив.
  - `merge` — `merge_players(from, into)` → `identity_check` токена `from` → null.
  - `submit_ratings by token` — с секретом отправляет от игрока токена; с просроченным/чужим → `invalid_identity`; старая сигнатура `(uuid, uuid, jsonb)` → `update_required`.
  - `grants` — `set role anon`: `telegram_check_identity` → ошибка прав; `identity_start` работает; `select from player_identity_tokens` → ошибка прав.
- [ ] **Step 2: Обновить `ratings.test.sql`**: где вызывается `submit_ratings(g, rater, …)`, получать секрет через вспомогательную `pg_temp.token_for(player uuid) returns text` (вставляет confirmed-строку напрямую) и звать новую сигнатуру.
- [ ] **Step 3: `pnpm test:sql`** — Expected: FAIL (функций нет).
- [ ] **Step 4: Написать миграцию** по Interfaces выше.
- [ ] **Step 5: `pnpm test:sql`** — Expected: все файлы PASS.
- [ ] **Step 6: Commit** `git add supabase/migrations/20261224000000_identity_tokens.sql supabase/tests/identity.test.sql supabase/tests/ratings.test.sql && git commit -m "Подтверждение игрока через Telegram: таблица токенов и RPC"`

### Task 2: Бот — Start `me_…` и кнопки «Да, это я / Нет»

**Files:**
- Create: `supabase/functions/_shared/identity-messages.ts`, `supabase/functions/_shared/identity-messages.test.ts`
- Modify: `supabase/functions/telegram-bot/index.ts`
- Modify: `docs/TELEGRAM_BOT.md` (раздел «Подтверждение на сайте»)

**Interfaces:**
- Consumes: `telegram_check_identity`, `telegram_answer_identity` (Task 1).
- Produces в `identity-messages.ts`:
  - `parseIdentityStart(match: string): string | null` — `"me_<challenge>"` → challenge (только `[A-Za-z0-9_-]{1,60}`), иначе null.
  - `identityKeyboard(challenge: string): InlineKeyboard` — кнопки `"Да, это я"` → `me_yes:<c>`, `"Нет"` → `me_no:<c>`.
  - `parseIdentityAnswer(data: string): { challenge: string; yes: boolean } | null`
  - `identityCheckReply(r: CheckResult): { text: string; keyboard?: InlineKeyboard }` и `identityAnswerReply(r: AnswerResult): string`, где `CheckResult`/`AnswerResult` — union из Task 1.

Тексты (точно):
- ask: `Подтвердить вход на сайте как ${name}?`
- confirmed: `Готово, ${name}! Возвращайся на сайт.`
- declined: `Хорошо, вход отменён.`
- not_yours: `Этот профиль не твой.`
- linked_to_other: `Этот профиль не твой. Ты у нас записан как ${other}.`
- expired: `Ссылка устарела, нажми «Подтвердить» на сайте ещё раз.`

- [ ] **Step 1: Тесты** в `identity-messages.test.ts`: `parseIdentityStart("me_abc-_9")` → `"abc-_9"`; `parseIdentityStart("pay")`/`("me_")`/`("me_a b")` → null; `callback_data` обеих кнопок для challenge из 22 символов ≤ 64 байт и проходит `parseIdentityAnswer` туда и обратно; `parseIdentityAnswer("rc:x")` → null; каждый текст выше для каждого result; у `ask` есть клавиатура, у остальных нет.
- [ ] **Step 2: `pnpm test supabase/functions/_shared/identity-messages`** — FAIL.
- [ ] **Step 3: Реализовать `identity-messages.ts`.**
- [ ] **Step 4: Тест PASS.**
- [ ] **Step 5: Подключить в `index.ts`:** в `bot.command("start")` первым делом — если чат личный и `parseIdentityStart(ctx.match)` дал challenge: `admin.rpc("telegram_check_identity", {p_challenge, p_user_id: ctx.from.id, p_username: ctx.from.username ?? null})`, ответить `identityCheckReply` (с `reply_markup`) и `return`; ошибка RPC → `"Не получилось проверить, попробуй ещё раз."`. Обработчик `bot.callbackQuery(/^me_(yes|no):/, …)` регистрировать **до** `bot.on("callback_query:data")`: `telegram_answer_identity`, `editMessageText(identityAnswerReply(...), { reply_markup: { inline_keyboard: [] } })`, `answerCallbackQuery()`.
- [ ] **Step 6: `pnpm typecheck && pnpm test`** — PASS.
- [ ] **Step 7: Commit** `git commit -m "Бот: подтверждение входа на сайте кнопкой «Да, это я»"` (с файлами шага).

### Task 3: Сайт — хранение, сервисы, моки

**Files:**
- Modify: `src/lib/ratingDraft.ts`, его тест (если нет — `src/lib/ratingDraft.test.ts`)
- Create: `src/services/identityService.ts`, `src/mocks/identityService.ts`, `src/lib/identity.ts`, `src/lib/identity.test.ts`
- Modify: `src/types/domain.ts`, `vite.config.ts` (`"services/identityService"` в `mockAliases`), `.env.example` (`# VITE_TELEGRAM_BOT_USERNAME=` с комментарием), `src/vite-env.d.ts` (если типы env там)
- Modify: `src/services/ratingsService.ts`, `src/mocks/ratingsService.ts`, `src/services/ratingErrors.ts`

**Interfaces:**
- Produces:
  - `src/types/domain.ts`: `type DeviceMe = { playerId: string; secret: string }`; `type IdentityStart = { result: "ok"; challenge: string; secret: string } | { result: "not_found" | "no_telegram" | "too_many" }`; `type IdentityStatus = { status: "pending" | "confirmed" | "declined" | "expired"; player_id?: string; reject_reason?: "not_yours" | "linked_to_other"; other_player_name?: string }`.
  - `ratingDraft.ts`: `loadMe(): DeviceMe | null` (ключ `vb-me`; удаляет старый `vb-rate-me`; битый JSON → null), `saveMe(me: DeviceMe)`, `forgetMe()`. `whoView(players, rememberedId: string | null)` без изменений.
  - `identityService`: `start(playerId): Promise<IdentityStart>`, `status(challenge, secret): Promise<IdentityStatus>`, `check(secret): Promise<string | null>` (player_id), `forget(secret): Promise<void>`.
  - `src/lib/identity.ts`: `botConfirmLink(challenge: string, botUsername = import.meta.env.VITE_TELEGRAM_BOT_USERNAME): string | null` → `https://t.me/${bot}?start=me_${challenge}`, `null` если имени нет (с `@` в начале — убрать).
  - `ratingsService.submit(gameId: string, secret: string, ratings: RatingInput[])` → RPC с `p_secret`.
  - `RatingErrorCode` += `"invalid_identity" | "update_required"`.
- Мок `identityService`: `start` → `no_telegram`, если у игрока в `db.players` нет ни `telegram_username`, ни `telegram_user_id`; иначе `challenge = uid()`, `secret = "mock-" + playerId`. `status` → `pending` первые 3 с после `start`, затем `confirmed`. `check(secret)` → playerId из `mock-<id>`, если игрок есть, иначе null. Мок `ratingsService.submit` берёт оценщика из `mock-<id>`, иначе `invalid_identity`.

- [ ] **Step 1: Тесты:** `ratingDraft` — `saveMe/loadMe` туда-обратно; `localStorage["vb-rate-me"]="x"` → `loadMe()` null и ключ удалён; мусор в `vb-me` → null. `identity.test.ts` — ссылка для `"vb_bot"` и `"@vb_bot"`, `undefined`/`""` → null. Тест мока `identityService` (`src/mocks/identityService.test.ts`, fake timers): pending до 3 с, затем confirmed; `check("mock-<существующий>")` → id.
- [ ] **Step 2: `pnpm test`** — FAIL.
- [ ] **Step 3: Реализовать** по Interfaces; поправить вызовы `loadMe/saveMe` в `RateGamePage`/`MePage` минимально, чтобы собиралось (полная логика — Task 5/6).
- [ ] **Step 4: `pnpm typecheck && pnpm test`** — PASS (кроме тестов страниц, которые Task 5/6 переписывают; если падают из-за формы `vb-me` — поправить фикстуры здесь).
- [ ] **Step 5: Commit** `git commit -m "Сайт: сервис подтверждения игрока и хранение токена устройства"`.

### Task 4: Экран «Подтверди, что это ты»

**Files:**
- Create: `src/components/identity/useIdentityConfirm.ts`, `src/components/identity/ConfirmIdentity.tsx`, `src/components/identity/ConfirmIdentity.test.tsx`

**Interfaces:**
- Consumes: `identityService`, `botConfirmLink`, `DeviceMe` (Task 3).
- Produces:
  - `useIdentityConfirm(playerId: string, onConfirmed: (me: DeviceMe) => void): { state: ConfirmState; retry(): void }`, где `ConfirmState = {kind:"starting"} | {kind:"no_telegram"} | {kind:"too_many"} | {kind:"waiting"; link: string | null; rejected?: {reason:"not_yours"|"linked_to_other"; otherName?: string}} | {kind:"declined"} | {kind:"expired"} | {kind:"error"; message: string}`. Опрос `status` каждые 2000 мс в состоянии `waiting` и сразу при `visibilitychange` → `visible`; ошибка сети при опросе игнорируется (опрос продолжается); `confirmed` → `onConfirmed({playerId, secret})` и стоп.
  - `ConfirmIdentity({ playerName, playerId, onConfirmed, onNotMe, onNoTelegram? }: {...; onNoTelegram?: () => void })`.
- Вид (из `@/components/ui`): заголовок «Подтверди, что это ты», имя игрока с `Avatar`; `waiting` — `ButtonStack`: «Подтвердить в Telegram» (`<a href={link} target="_blank">`, иконка `Send`), «Это не я» (secondary); под кнопками «Жду подтверждения…». `rejected` — `Banner tone="danger"`: «Этот Telegram не связан с <имя>» или «Твой Telegram привязан к игроку <other>». `link === null` — вместо кнопки текст «Подтверждение временно недоступно». `no_telegram` — текст «Этот профиль не связан с Telegram. Нажми «Иду» в чате под напоминанием или попроси админа вписать твой ник» + «Это не я»; если передан `onNoTelegram`, вызвать его вместо показа текста. `declined` — «Вход отменён в Telegram», `expired` — «Ссылка устарела», `too_many` — «Слишком много попыток, подожди 10 минут»; во всех трёх — «Попробовать снова» (`retry`) и «Это не я». `starting` — `Skeleton` на месте кнопки.

- [ ] **Step 1: Тесты** (`vi.mock("@/services/identityService")`, fake timers): `waiting → confirmed` вызывает `onConfirmed({playerId:"p1", secret:"s"})`; ссылка кнопки = `https://t.me/<бот>?start=me_<challenge>` (стаб env); `not_yours` показывает баннер и продолжает опрос; `linked_to_other` с именем; ошибка сети в `status` не показывает ошибку и следующий тик подтверждает; `visibilitychange` вызывает `status` сразу; без имени бота — текст «Подтверждение временно недоступно», ссылки нет; `no_telegram` с `onNoTelegram` вызывает его; `declined` → «Попробовать снова» снова зовёт `start`.
- [ ] **Step 2: FAIL. Step 3: реализовать. Step 4: PASS** (`pnpm test src/components/identity`).
- [ ] **Step 5: Commit** `git commit -m "Экран подтверждения игрока через Telegram"`.

### Task 5: Оценка игры — только подтверждённым

**Files:**
- Modify: `src/pages/RateGamePage.tsx`, `src/pages/RateGamePage.test.tsx`

**Interfaces:**
- Consumes: `loadMe/saveMe/forgetMe`, `identityService.check/forget`, `ConfirmIdentity`, `ratingsService.submit(gameId, secret, …)`.
- Шаги: `Step = "who" | "confirm" | "card" | "summary" | "done"`; состояние `confirming: string | null` (кого подтверждаем).

Логика:
- При загрузке: `me = loadMe()`; если есть — `identityService.check(me.secret)`; не совпал с `me.playerId` или null → `forgetMe()`, `me = null`. Запомненным для `whoView` считается только проверенный `me.playerId`.
- Черновик: если `draft.raterId` ≠ проверенный `me.playerId` → `step="confirm"` для `draft.raterId`, черновик сохраняется; после подтверждения → `card` с черновиком.
- `pickMe(id)`: если `me?.playerId === id` → как сейчас; иначе `step="confirm"`. `onConfirmed(me)` → `saveMe(me)`, далее как старый `pickMe`.
- `notMe()`: `identityService.forget(me.secret)` в фоне (ошибку игнорировать) + `forgetMe()`.
- `send` ошибки: `invalid_identity` → `forgetMe()`, `step="confirm"` для `draft.raterId`, черновик цел, текст «Подтверди ещё раз, что это ты»; `update_required` → «Обнови страницу — сайт обновился».

- [ ] **Step 1: Тесты:** неподтверждённое устройство, выбор себя → экран подтверждения, после подтверждения — карточки; подтверждённое (`check` → тот же id) — сразу карточки; `check` → null → `vb-me` очищен, полный список; сохранённый черновик + неподтверждённое → подтверждение, затем та же карточка с теми же оценками; `submit` с `invalid_identity` → экран подтверждения, черновик цел; `submit` зовётся с секретом, а не с id.
- [ ] **Step 2: FAIL. Step 3: реализовать. Step 4: PASS.**
- [ ] **Step 5: Commit** `git commit -m "Оценка игры только после подтверждения через Telegram"`.

### Task 6: Вкладка «Я»

**Files:**
- Modify: `src/pages/MePage.tsx`, `src/pages/MePage.test.tsx`

Логика: `me` проверяется через `identityService.check` при открытии (пока идёт проверка — `PublicPlayerSkeleton` для `me.playerId`); недействителен → `forgetMe()`, «Кто ты?». Выбор в «Кто ты?» → `ConfirmIdentity` (с `onNoTelegram`); подтверждено → `saveMe`, карточка. `onNoTelegram` → карточка выбранного игрока без запоминания, над ней `Banner`: «Чтобы запомнить тебя на этом устройстве, нужен Telegram», «Это не я» возвращает к списку. «Это не я» у подтверждённого → `identityService.forget` + `forgetMe()`. Подзаголовок «Кто ты?» → «Выбери себя и подтверди в Telegram».

- [ ] **Step 1: Тесты:** подтверждённое → карточка; `check` null → «Кто ты?» и `vb-me` пуст; выбор → экран подтверждения → карточка, `vb-me` записан; `no_telegram` → карточка с баннером, `vb-me` пуст; удалённый игрок (`usePublicPlayer` → null) → забыт.
- [ ] **Step 2: FAIL. Step 3: реализовать. Step 4: PASS.**
- [ ] **Step 5: Скриншоты** `node scripts/screenshots.mjs /me /games/<id прошедшей мок-игры>/rate` — проверить экран подтверждения на телефоне и компьютере.
- [ ] **Step 6: Commit** `git commit -m "Вкладка «Я» запоминает игрока только после подтверждения"`.

### Task 7: Память проекта и итоговая проверка

**Files:**
- Modify: `CLAUDE.md` (раздел «Запоминание устройства»: подтверждение через бота, `vb-me`, 90 дней, правила сверки; «Деплой»: `VITE_TELEGRAM_BOT_USERNAME` в Vercel), `docs/PROJECT_LOG.md` (запись 2026-12-13 + в отложенное: удалить заглушку старой `submit_ratings` отдельной миграцией после выкладки).

- [ ] **Step 1: Обновить документы.**
- [ ] **Step 2: `pnpm typecheck && pnpm test && pnpm test:sql && pnpm lint && pnpm build`** — всё зелёное.
- [ ] **Step 3: Commit** `git commit -m "Память проекта: подтверждение игрока через Telegram"` и `git push`.
