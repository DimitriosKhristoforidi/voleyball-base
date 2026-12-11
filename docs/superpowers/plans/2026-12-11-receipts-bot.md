# Чеки об оплате через бота — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** игрок присылает чек боту в личку; бот читает сумму через OCR.space, находит долг и отмечает оплату, при несостыковке спрашивает «За что оплата?», остальное отдаёт админу на `/receipts`.

**Architecture:** вся логика решения — чистые функции в `supabase/functions/_shared/` (расчёт долгов, разбор сумм, сверка, тексты). Бот (`telegram-bot`) склеивает Telegram, OCR.space и базу; все записи в базу — через SECURITY DEFINER RPC в одной транзакции. Файлы чеков остаются в Telegram, админка смотрит их через новую функцию `receipt-file`.

**Tech Stack:** Deno edge functions + grammY 1.34, Postgres/RLS (миграция + SQL-тесты), React 19 + `@/components/ui`, vitest 2.

**Spec:** `docs/superpowers/specs/2026-12-11-receipts-bot-design.md`

## Global Constraints

- Тексты бота и интерфейса — по-русски. В интерфейсе только lucide-иконки, загрузка — скелетоны (CLAUDE.md).
- SECURITY DEFINER функции — `set search_path = public, pg_temp`; бот-RPC выдаются только `service_role`, админские — `authenticated`, `anon` — ничего.
- Допуск сверки — 1 сом. Диапазон долга: `[d − 1; max(d, N) + 1]`, `N` = `computeCeilPerPersonPayment` игры.
- Порядок сверки: один прошедший → все прошедшие (≥ 2) → один будущий → вопрос → (нет суммы) на проверку.
- «Прошедший» = `game_date <= bishkekToday()`.
- Записываем сумму из чека (переплата видна); частичная оплата — только после выбора игрока.
- `payment_method = 'bank_transfer'`, `payment_note = 'Чек в Telegram'`.
- Callback data `rc:<receipt uuid>:<n|all|other|wrong>` ≤ 64 байт.
- В кнопках вопроса не больше 6 долгов; ожидание ответа 24 часа.
- Файлы чеков в Supabase Storage не копируем.
- OCR.space: `https://api.ocr.space/parse/image`, секрет `OCR_SPACE_API_KEY`, файл ≤ 1 МБ.
- Коммиты от имени владельца, без `Co-Authored-By`.
- Перед «готово»: `pnpm typecheck && pnpm test && pnpm lint`, при SQL — `pnpm test:sql`.

## Review Focus

1. **Повторная доставка вебхука.** Telegram может прислать то же сообщение дважды — второй раз ничего не записывается (уникальность `chat_id + message_id`, `receipt_save` возвращает `created = false`). Тест в задаче 5.
2. **Двойное нажатие кнопки / админ успел отметить.** Второе нажатие или выбор уже оплаченной игры не добавляет денег (`receipt_apply` проверяет статус чека и `has_paid = false`). Тест в задаче 5.
3. **Расхождение расчёта долга бота и админки** (минуты, `is_billable`, резерв). Тест паритета в задаче 1.
4. **Числа-ловушки в чеке:** телефон `+996 555 123 456`, карта `**** 1234`, дата `12.12.2026`, время `21:40`, номер операции. Тесты в задаче 2.
5. **Фото больше 1 МБ / PDF больше 1 МБ / OCR без ключа или с ошибкой** — чек не теряется, уходит на проверку с причиной. Тесты в задаче 6.

---

### Task 1: Долги игрока на сервере

**Files:**
- Modify: `supabase/functions/_shared/telegram-payments.ts`
- Create: `supabase/functions/_shared/receipt-debts.ts`
- Test: `src/lib/payments.parity.test.ts`, `supabase/functions/_shared/receipt-debts.test.ts`

**Interfaces:**
- Produces (в `telegram-payments.ts`, экспорт):
  `participantRemaining(game: BillingGame, participantId: string): number` — остаток (округлён до 0.01) по формуле `calculateParticipantPayments`; `0`, если не платит или `has_paid`.
  `type BillingGame = { total_cost: number | null; start_time: string | null; end_time: string | null; participants_billing: (ParticipantBillingRow & { id: string; has_paid: boolean; paid_amount: number | null })[] }`.
  `computeCeilPerPersonPayment` начинает принимать `BillingGame` (совместимо с `GameRow`).
- Produces (в `receipt-debts.ts`):
  ```ts
  export interface PlayerDebt {
    participant_id: string; game_id: string; game_date: string;
    remaining: number;  // > 0
    per_person: number; // «Оплата по N», >= remaining округлённо
    currency: string;   // "сом"
    past: boolean;
  }
  export function debtsFromGames(games: (BillingGame & { id: string; game_date: string; status: string; currency: string })[], playerId: string, today: string): PlayerDebt[]
  export async function loadPlayerDebts(admin: SupabaseClient, playerId: string, today: string): Promise<PlayerDebt[]>
  ```
  Сортировка: по `game_date`, затем `participant_id`. Отменённые игры и `remaining <= 0` отбрасываются. `per_person = computeCeilPerPersonPayment(game) ?? Math.ceil(remaining)`.

- [ ] **Step 1: Тест паритета.** `src/lib/payments.parity.test.ts` импортирует `calculateParticipantPayments` из `@/lib/payments` и `participantRemaining` из `../../supabase/functions/_shared/telegram-payments`. На 4 играх (без минут; с разными `played_minutes`; с `waitlist`/`absent`/`is_billable=false`; частично оплаченный участник `paid_amount=200`) для каждого участника `expect(participantRemaining(g, p.id)).toBe(row.remaining_amount)` (для `has_paid` — `0`).
- [ ] **Step 2: Тест `debtsFromGames`.** Отменённая игра не попадает; `past` по `today`; оплаченный не попадает; порядок по дате; `per_person` = «Оплата по N».
- [ ] **Step 3: Прогнать** `pnpm test payments.parity receipt-debts` — FAIL (нет функций).
- [ ] **Step 4: Реализовать** `participantRemaining`, `BillingGame` в `telegram-payments.ts` и `debtsFromGames`/`loadPlayerDebts` в `receipt-debts.ts`. `loadPlayerDebts`: выбрать `game_participants` игрока с `has_paid = false` → id игр → одной выборкой игры (`id, game_date, status, total_cost, start_time, end_time, venue:venues(currency)`) с участниками (`id, status, is_billable, played_minutes, has_paid, paid_amount, player_id`) → `debtsFromGames`. Валюта — `mapCurrencyLabel` как в `telegram-message.ts`.
- [ ] **Step 5: Прогнать** — PASS; `pnpm typecheck` — PASS.
- [ ] **Step 6: Commit** «Расчёт долгов игрока для бота».

### Task 2: Суммы из текста чека

**Files:**
- Create: `supabase/functions/_shared/receipt-amounts.ts`
- Test: `supabase/functions/_shared/receipt-amounts.test.ts`, фикстуры `supabase/functions/_shared/__fixtures__/receipts/*.txt`

**Interfaces:**
- Produces: `parseAmounts(text: string): number[]` — уникальные суммы > 0 и < 100 000, по убыванию «уверенности»: сначала числа рядом с `сумма|итого|к оплате|переведено|сом|KGS|с\b`, затем прочие «денежные» (`480`, `480,00`, `1 201.50`).

- [ ] **Step 1: Тесты на синтетике.** `"Сумма 480,00 KGS"` → `[480]`; `"Итого: 1 201.50 сом"` → `[1201.5]`; телефон `+996 555 123 456`, карта `**** 1234`, дата `12.12.2026`, время `21:40`, номер операции `№ 2026121100045` — не суммы; `"Комиссия 0 сом\nСумма 960 сом"` → первая `960`, `0` нет; пустой текст → `[]`.
- [ ] **Step 2: Прогнать** — FAIL.
- [ ] **Step 3: Реализовать** `parseAmounts` (регулярки по строкам; пробел/неразрывный пробел как разделитель тысяч; запятая или точка как десятичный).
- [ ] **Step 4: Прогнать** — PASS. Commit «Разбор сумм из текста чека».
- [ ] **Step 5 (ждёт образцов владельца):** прогнать каждый присланный скриншот через OCR.space (скрипт в scratchpad, ключ из окружения не логировать), сохранить текст в `__fixtures__/receipts/<банк>-<n>.txt` (номера и имена замазать), добавить тест `parseAmounts(fixture)[0] === <сумма перевода>` на каждый, поправить регулярки. Если образцов нет к моменту деплоя — задача остаётся открытой, остальное можно выкатывать: несовпадение всё равно уходит в вопрос или на проверку.

### Task 3: Сверка и выбор игрока

**Files:**
- Create: `supabase/functions/_shared/receipt-match.ts`
- Test: `supabase/functions/_shared/receipt-match.test.ts`

**Interfaces:**
- Consumes: `PlayerDebt` (задача 1).
- Produces:
  ```ts
  export interface PayItem { participant_id: string; add: number; close: boolean }
  export interface ChoiceOption { participant_ids: string[]; label_date: string; remaining: number } // в options чека
  export type MatchResult =
    | { kind: "no_debt" }
    | { kind: "paid"; amount: number; items: PayItem[] }
    | { kind: "ask"; amount: number; options: ChoiceOption[]; all: ChoiceOption | null }
    | { kind: "review"; reason: string };
  export function matchReceipt(amounts: number[], debts: PlayerDebt[]): MatchResult
  export function applyChoice(amount: number, chosen: ChoiceOption, current: PlayerDebt[]):
    { kind: "paid"; items: PayItem[]; partial: boolean } | { kind: "already_paid" }
  ```
- Правила `matchReceipt` — ровно порядок из спеки. Один долг: `items = [{ add: amount, close: true }]`. Все прошедшие: каждому `add = remaining`, разница `amount − Σ` прибавляется к самой поздней игре, все `close: true`. `ask`: `amount` = первая (по порядку разбора) из `amounts`, не превышающая `Σmax(d,N)+1`, иначе наибольшая; `options` — до 6 самых ранних долгов (прошедшие, затем будущие); `all` — если долгов ≥ 2. `amounts` пусто и есть долги → `review` «не нашёл сумму в чеке».
- `applyChoice`: берёт свежие долги `current`; если какого-то из `chosen.participant_ids` нет в `current` → `already_paid`. Сумма ≥ Σremaining − 1 → как «оплачено» (одна игра: `add = amount`; несколько: как правило «все прошедшие»). Меньше → частичная: распределять `amount` от ранней игры к поздней, `close = (add >= remaining − 1)`, `partial: true`.

- [ ] **Step 1: Тесты `matchReceipt`:** нет долгов → `no_debt`; 480 при долге 480 → paid add 480; 481 при долге 420 и N=481 → paid add 481; 482 при N=481 → ask; 479 → paid (допуск); 300 при долге 480 → ask amount 300; два прошедших по 480, сумма 960 → paid обоим, 970 при N=485 → разница 10 к поздней; совпадение с будущим, когда прошедших нет → paid будущего; прошедший 480 и будущий 480, сумма 480 → прошедший; два прошедших по 480, сумма 480 → самый ранний; 8 долгов → в options 6; amounts `[]` → review.
- [ ] **Step 2: Тесты `applyChoice`:** 300 за долг 480 → add 300, close false, partial; 960 за «все» (480+480) → оба close; выбранная игра уже оплачена → `already_paid`; 300 за «все» (200+480) → 200 close, 100 не close.
- [ ] **Step 3: FAIL → реализовать → PASS.** Commit «Сверка чека с долгами».

### Task 4: Тексты, кнопки, кнопка «Отправить чек»

**Files:**
- Modify: `supabase/functions/_shared/bot-messages.ts` (тип `InlineKeyboard`, кнопка в долгах)
- Modify: `supabase/functions/_shared/pinned-reminder.ts`, `supabase/functions/send-game-reminder/index.ts`, `supabase/functions/scheduled-tasks/index.ts`, `supabase/functions/telegram-bot/index.ts` (передать имя бота)
- Create: `supabase/functions/_shared/receipt-messages.ts`
- Test: `supabase/functions/_shared/receipt-messages.test.ts`, существующие `bot-messages.test.ts`, `pinned-reminder.test.ts`

**Interfaces:**
- `InlineKeyboard.inline_keyboard` — массив строк кнопок `{ text; callback_data } | { text; url }`.
- `payLink(botUsername: string): string` → `https://t.me/<username>?start=pay`.
- `reminderContent(game, appUrl, { photo, withPayment, botUsername?: string })`: при `withPayment && botUsername && status !== 'cancelled'` — вторая строка кнопок `[{ text: "💸 Отправить чек", url: payLink(..) }]`.
- Напоминание о долгах (`send-game-reminder`, mode `debts`): последний кусок уходит с той же URL-кнопкой.
- `botUsername(api: Api): Promise<string | null>` в `receipt-messages.ts` — `getMe` с кэшем на время жизни функции.
- `receipt-messages.ts` (чистые): `paidText(items: {game_date; add; remaining_before; close}[], currency)`; `askText(amount, currency)`; `askKeyboard(receiptId, options, all)` (по кнопке в строке + «За другого игрока», «Сумма не та»); `parseReceiptCallback(data): { receiptId: string; choice: number | "all" | "other" | "wrong" } | null`; константы `START_PAY_TEXT`, `NOT_FOUND_TEXT`, `NO_DEBT_TEXT`, `REVIEW_TEXT`, `NO_AMOUNT_TEXT`, `DUPLICATE_TEXT`, `ALREADY_PAID_TEXT`, `NOT_A_RECEIPT_TEXT`. Даты — формат «Сб, 12 декабря» как в существующих сообщениях бота.

- [ ] **Step 1: Тесты:** `parseReceiptCallback("rc:<uuid>:2")` → choice 2; `all|other|wrong`; мусор → null; длина всех callback ≤ 64; `askKeyboard` при 2 долгах содержит «Все сразу — 960 сом»; `paidText` для частичной: «Отметил 300 из 480 за Сб, 12 декабря, осталось 180»; `reminderContent` с `botUsername` и `withPayment` → URL-кнопка, без `withPayment` — нет, отменённая — без кнопок.
- [ ] **Step 2: FAIL → реализовать → PASS**; во всех трёх функциях передать `botUsername(bot.api)` в `reminderContent`. `pnpm typecheck` PASS.
- [ ] **Step 3: Commit** «Тексты и кнопки для чеков».

### Task 5: База: чеки и RPC

**Files:**
- Create: `supabase/migrations/20261216000000_payment_receipts.sql`
- Test: `supabase/tests/receipts.test.sql`
- Modify: `src/types/database.ts`

**Interfaces (SQL):**
- Таблица `payment_receipts` — колонки из спеки; `status text check (status in ('new','auto_paid','awaiting_choice','paid_by_choice','needs_review','no_debt','resolved','dismissed'))` default `'new'`; `unique (telegram_chat_id, telegram_message_id)`; индекс по `file_unique_id`; индекс по `status`; RLS: `authenticated` select; изменения — только через RPC.
- `receipt_player(p_user_id bigint, p_username text) returns uuid` — service_role. Поиск как в `telegram_rsvp` (id, затем ник без `@` и регистра, только `telegram_user_id is null`; запоминает id). Новых не создаёт. Неактивного тоже находит.
- `receipt_save(p_chat_id bigint, p_message_id bigint, p_user_id bigint, p_player_id uuid, p_file_id text, p_file_unique_id text, p_mime text) returns table (id uuid, created boolean, duplicate boolean)` — service_role; `on conflict do nothing` + возврат существующей; `duplicate` = есть другой чек с тем же `file_unique_id`.
- `receipt_update(p_id uuid, p_status text, p_reason text default null, p_ocr_text text default null, p_amounts numeric[] default null, p_amount_shown numeric default null, p_options jsonb default null, p_question_message_id bigint default null) returns void` — service_role.
- `receipt_apply(p_id uuid, p_items jsonb, p_status text, p_amount numeric) returns boolean` — service_role. Блокирует строку чека; если статус не `new`/`awaiting_choice` → `false`. Для каждого `{participant_id, add, close}`: `update game_participants set paid_amount = coalesce(paid_amount,0)+add, has_paid = has_paid or close, payment_method='bank_transfer', payment_note='Чек в Telegram' where id = … and not has_paid`; если хоть одна строка не обновилась — `raise` (транзакция откатится, бот вернёт чек на проверку). Иначе статус, `participant_ids`, `amount_paid`, `answered_at = now()`; `true`.
- `receipt_expire() returns table (id uuid, telegram_chat_id bigint, question_message_id bigint)` — service_role; `awaiting_choice` старше 24 ч → `needs_review`, reason «Игрок не ответил на вопрос», возвращает переведённые.
- `resolve_receipt(p_id uuid, p_status text, p_player_id uuid default null, p_participant_ids uuid[] default null) returns void` — authenticated; `p_status in ('resolved','dismissed')`; при `p_player_id`: пишет его в чек и запоминает `telegram_user_id` игроку, если у игрока пусто и у других такого id нет; `resolved_by = auth.uid()`, `resolved_at = now()`.

- [ ] **Step 1: SQL-тесты** (`receipts.test.sql`, стиль `newcomers.test.sql`): поиск по id и по нику с запоминанием id, неизвестный → null; `receipt_save` дважды с тем же сообщением → второй `created = false`; тот же `file_unique_id` от другого сообщения → `duplicate = true`; `receipt_apply` закрывает долг и пишет `bank_transfer`/`Чек в Telegram`; повторный `receipt_apply` → `false`, деньги не удвоились; `receipt_apply` по уже оплаченному участнику → ошибка, `paid_amount` не изменился; частичная (`close = false`) → `has_paid` остаётся `false`; `receipt_expire` переводит старый `awaiting_choice`, свежий не трогает; `resolve_receipt` от `authenticated` привязывает игрока и telegram id, не перетирает чужой id; `anon` не читает таблицу и не вызывает RPC; `authenticated` не вызывает бот-RPC; все функции `prosecdef` с `pg_temp` в `search_path`.
- [ ] **Step 2: Прогнать** `pnpm test:sql` — FAIL.
- [ ] **Step 3: Написать миграцию** — PASS. Типы в `database.ts` (таблица Row/Insert never/Update never, функции `resolve_receipt`).
- [ ] **Step 4: Commit** «Таблица чеков и RPC».

### Task 6: OCR.space и файл из Telegram

**Files:**
- Create: `supabase/functions/_shared/telegram-file.ts`, `supabase/functions/_shared/ocr.ts`
- Test: `supabase/functions/_shared/ocr.test.ts`, `supabase/functions/_shared/telegram-file.test.ts`

**Interfaces:**
- `type ReceiptFile = { file_id: string; file_unique_id: string; mime: string; size: number | null }`.
- `pickReceiptFile(msg: { photo?: { file_id; file_unique_id; file_size? ; width; height }[]; document?: { file_id; file_unique_id; mime_type?; file_size? } }): ReceiptFile | null` — фото: самый большой размер с `file_size <= 1_000_000` (если у всех нет размера — последний); документ: только `image/jpeg|image/png|application/pdf`; иное → null.
- `downloadTelegramFile(token: string, api: Api, fileId: string): Promise<{ bytes: Uint8Array; mime: string | null }>` — `getFile` → `https://api.telegram.org/file/bot<token>/<file_path>`.
- `ocrSpace(bytes: Uint8Array, mime: string, apiKey: string | undefined, fetchImpl = fetch): Promise<{ text: string } | { error: string }>` — multipart (`file`, `language=rus`, `OCREngine=2`, `scale=true`, `isTable=false`, для PDF `filetype=PDF`), таймаут 15 с через `AbortController`; без ключа → `{ error: "нет ключа OCR" }`; `IsErroredOnProcessing` или HTTP ≠ 200 → `{ error }`; текст — склейка `ParsedResults[].ParsedText`. Файл > 1 МБ → `{ error: "файл больше 1 МБ" }` без запроса.

- [ ] **Step 1: Тесты** `pickReceiptFile` (выбор размера ≤ 1 МБ, PDF ок, `.docx` → null, видео → null) и `ocrSpace` с подменным `fetchImpl` (успех склеивает текст; ошибка обработки; HTTP 500; нет ключа; > 1 МБ не вызывает fetch).
- [ ] **Step 2: FAIL → реализовать → PASS.** Commit «OCR.space и файлы из Telegram».

### Task 7: Бот: приём чека и вопрос

**Files:**
- Create: `supabase/functions/_shared/receipt-flow.ts`
- Modify: `supabase/functions/telegram-bot/index.ts`
- Test: `supabase/functions/_shared/receipt-flow.test.ts`

**Interfaces:**
- Consumes: задачи 1–6.
- Produces:
  ```ts
  export interface ReceiptDeps {
    findPlayer(userId: number, username: string | null): Promise<string | null>;
    save(r: { chat_id: number; message_id: number; user_id: number; player_id: string | null; file: ReceiptFile }): Promise<{ id: string; created: boolean; duplicate: boolean }>;
    update(id: string, patch: { status: string; reason?: string; ocr_text?: string; amounts?: number[]; amount_shown?: number; options?: ReceiptOptions; question_message_id?: number }): Promise<void>; // → receipt_update
    apply(id: string, items: PayItem[], status: "auto_paid" | "paid_by_choice", amount: number): Promise<boolean>;
    debts(playerId: string): Promise<PlayerDebt[]>;
    readText(file: ReceiptFile): Promise<{ text: string } | { error: string }>;
    reply(text: string, keyboard?: InlineKeyboard): Promise<{ message_id: number }>;
    editQuestion(messageId: number, text: string): Promise<void>;
  }
  export async function handleReceipt(deps: ReceiptDeps, msg: { chat_id; message_id; from_id; username; file: ReceiptFile }): Promise<void>
  export interface ReceiptOptions { amount: number; currency: string; list: ChoiceOption[]; all: ChoiceOption | null }
  export interface ReceiptRow { id: string; status: string; telegram_user_id: number; player_id: string | null; options: ReceiptOptions | null; question_message_id: number | null }
  export async function handleReceiptChoice(deps: ReceiptDeps & { loadReceipt(id: string): Promise<ReceiptRow | null> }, cb: { receiptId: string; choice: number | "all" | "other" | "wrong"; from_id: number }): Promise<string /* toast */>
  ```
  Вся последовательность из спеки — в этих двух функциях, бот только собирает `deps` из Supabase/grammY.
- `telegram-bot/index.ts`:
  - `bot.command("start")` в личке с `ctx.match === "pay"` или без аргумента → `START_PAY_TEXT` (+ прежний текст без аргумента).
  - `bot.on(["message:photo", "message:document"])` только при `chat.type === "private"` → `sendChatAction("typing")`, затем `EdgeRuntime.waitUntil(handleReceipt(...))` и сразу выход; ошибки — в лог и ответ `REVIEW_TEXT`, если чек уже сохранён.
  - Прочие сообщения в личке (не команда) → `NOT_A_RECEIPT_TEXT`.
  - `callback_query:data` с префиксом `rc:` → `handleReceiptChoice` → `answerCallbackQuery(toast)`; префикс `rsvp:` — как раньше.

- [ ] **Step 1: Тесты `handleReceipt` с фейковыми deps:** неизвестный → сохранён без игрока, `needs_review`, ответ `NOT_FOUND_TEXT`; повторная доставка (`created=false`) → ни ответа, ни записи; `duplicate` → review + `DUPLICATE_TEXT`; ошибка OCR → review с причиной + `NO_AMOUNT_TEXT`; нет долгов → `no_debt` + `NO_DEBT_TEXT`; совпало → `apply(auto_paid)` + `paidText`; `apply` вернул false/бросил → review + `REVIEW_TEXT`; несостыковка → `reply(askText, askKeyboard)` и `update(awaiting_choice, options, question_message_id)`.
- [ ] **Step 2: Тесты `handleReceiptChoice`:** чужой `from_id` → toast «Это не твой чек», ничего; чек не `awaiting_choice` → «Уже обработано»; выбор игры → `apply(paid_by_choice)` + `editQuestion(paidText)`; частичная → текст «осталось …»; `already_paid` → review + `ALREADY_PAID_TEXT`; `other`/`wrong` → review с причиной «За другого игрока»/«Игрок: сумма не та» + `REVIEW_TEXT`.
- [ ] **Step 3: FAIL → реализовать `receipt-flow.ts` → PASS.**
- [ ] **Step 4: Подключить в `telegram-bot/index.ts`** (deps на `createAdminClient()` + RPC из задачи 5, `loadPlayerDebts`, `downloadTelegramFile` + `ocrSpace`, `ctx.api`). `pnpm typecheck` PASS.
- [ ] **Step 5: Commit** «Бот принимает чеки в личке».

### Task 8: Истечение вопроса и функция `receipt-file`

**Files:**
- Modify: `supabase/functions/scheduled-tasks/index.ts`
- Create: `supabase/functions/receipt-file/index.ts`
- Modify: `scripts/deploy-edge-functions.mjs` (`"receipt-file": { verifyJwt: true }`), его тест, если есть

**Interfaces:**
- `scheduled-tasks`: после текущих шагов — `rpc("receipt_expire")`, для каждой строки `editMessageReplyMarkup(chat, question_message_id, { inline_keyboard: [] })` и сообщение «Не дождался ответа — передал чек админу 👀» (ошибки Telegram игнорировать); счётчик `expired` в ответе.
- `receipt-file`: `GET ?id=<uuid>` (или POST `{ id }` — как удобнее `functions.invoke`), авторизация как в `send-game-reminder` (`auth.getUser()` по заголовку), затем service-клиентом `file_id, mime` чека → `downloadTelegramFile` → `Response(bytes, { headers: { "Content-Type": mime ?? "application/octet-stream", "Cache-Control": "private, max-age=3600" } })`; нет чека → 404; Telegram не отдал → 410 `{ error: "Чек больше недоступен в Telegram" }`. CORS — `_shared/cors.ts`.

- [ ] **Step 1:** реализовать оба; `pnpm typecheck` PASS; `node scripts/deploy-edge-functions.mjs receipt-file --dry-run` показывает `verify_jwt: true` и файлы `_shared`.
- [ ] **Step 2: Commit** «Истечение вопроса и просмотр чека».

### Task 9: Админка: проверка чеков

**Files:**
- Create: `src/services/receiptsService.ts`, `src/mocks/receiptsService.ts` (+ алиас в `vite.config.ts`), `src/pages/ReceiptsPage.tsx`, `src/components/receipts/ReceiptImage.tsx`
- Modify: `src/app/App.tsx` (`/receipts`), `src/pages/DashboardPage.tsx` (баннер), `src/components/games/detail/ParticipantSheet.tsx` (ссылка «Чек»), `src/components/skeletons/ScreenSkeletons.tsx` (`ReceiptsSkeleton`), `src/types/domain.ts`
- Test: `src/pages/ReceiptsPage.test.tsx`

**Interfaces:**
- `domain.ts`: `type ReceiptStatus = ...` (как в SQL), `interface PaymentReceipt { id; created_at; status; reason: string | null; player: { id; full_name } | null; telegram_user_id: number | null; amounts_found: number[]; amount_paid: number | null; participant_ids: string[] }`.
- `receiptsService`: `listForReview(): Promise<PaymentReceipt[]>` (`needs_review`, новые сверху); `countForReview(): Promise<number>`; `forParticipant(participantId): Promise<PaymentReceipt | null>` (`participant_ids @> {id}`, последний); `image(id): Promise<Blob>` (`functions.invoke("receipt-file")`, ответ как Blob); `resolve(id, status: "resolved" | "dismissed", opts?: { playerId?: string; participantIds?: string[] })` → RPC `resolve_receipt`.
- `ReceiptImage({ receiptId })` — грузит Blob → `URL.createObjectURL`, освобождает при размонтировании; пока грузится — `Skeleton`; ошибка 410 — текст «Чек больше недоступен в Telegram».
- `ReceiptsPage` (`/receipts`): список карточек: `ReceiptImage` (по тапу — на весь экран в `AppModal`), кто прислал (или «Незнакомый в Telegram»), найденные суммы, причина, дата. Для известного игрока — его неоплаченные участия (через `gameParticipantsService` / `calculateParticipantPayments`) с кнопкой «Отметить оплату» (ставит `has_paid`, `paid_amount += остаток`, `bank_transfer`, `Чек в Telegram`, затем `resolve(resolved, participantIds)`), и «Отклонить» (`ConfirmDialog` → `dismissed`). Для незнакомого — сначала `AppSelect` игрока → «Привязать» (`resolve` не вызываем до оплаты: передаём `playerId` при первом `resolve`; до этого показываем долги выбранного). Пусто — `EmptyState icon={ReceiptText}` «Чеков на проверку нет». Загрузка — `ReceiptsSkeleton`.
- Дашборд: баннер «Чеки на проверку: N» как «Новые из Telegram», ведёт на `/receipts`, скрыт при 0.
- `ParticipantSheet`: если `forParticipant` вернул чек — строка «Чек» (иконка `ReceiptText`) → `AppModal` с `ReceiptImage`.
- Мок: 2 чека на проверку (один с игроком `p1`, один незнакомый), `image` возвращает Blob из SVG.

- [ ] **Step 1: Тест `ReceiptsPage`** (мок-сервисы через `vi.mock`, как в `RateGamePage.test.tsx`): показывает причину и сумму; «Отклонить» → `resolve(id, "dismissed")`; незнакомый: без выбора игрока нет кнопок оплаты.
- [ ] **Step 2: FAIL → реализовать → PASS.**
- [ ] **Step 3: Проверить в мок-режиме** скриншотами (390×844): `/receipts`, `?slow`, дашборд с баннером, шторка участника с «Чек». Ошибок в консоли, кроме аналитики Vercel, нет.
- [ ] **Step 4: Commit** «Админка: чеки на проверку».

### Task 10: Документация, память, выкатка

**Files:**
- Modify: `docs/TELEGRAM_BOT.md` (раздел «Чеки»: личка, `/start pay`, секрет `OCR_SPACE_API_KEY`, функция `receipt-file`), `CLAUDE.md` (предметное правило «Чеки», маршрут `/receipts`, функция в списке и в «Деплой»), `docs/PROJECT_LOG.md`.

- [ ] **Step 1:** обновить документы; `pnpm typecheck && pnpm test && pnpm lint && pnpm test:sql && pnpm build` — PASS. Commit «Документация: чеки через бота».
- [ ] **Step 2 (после явного «да» владельца):** применить миграцию; развернуть `telegram-bot`, `send-game-reminder`, `scheduled-tasks`, `receipt-file` (`pnpm deploy:functions …` или коннектор Supabase); проверить запуск `receipt-file` и `telegram-bot` через `net.http_post` (ответ функции, а не ошибка загрузки); влить в `main`.
- [ ] **Step 3:** попросить владельца прислать боту в личку тестовый чек и проверить: ответ в личке, отметку в админке, просмотр чека.
