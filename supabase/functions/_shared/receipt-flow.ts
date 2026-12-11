// The whole conversation about one receipt, independent of Telegram and the
// database (both come in as `deps`, so it is tested with fakes).
import type { InlineKeyboard } from "./bot-messages.ts";
import type { PlayerDebt } from "./receipt-debts.ts";
import { parseAmounts } from "./receipt-amounts.ts";
import { applyChoice, matchReceipt, type ChoiceOption, type PayItem } from "./receipt-match.ts";
import {
  ALREADY_PAID_TEXT,
  askKeyboard,
  askText,
  DUPLICATE_TEXT,
  NO_AMOUNT_TEXT,
  NO_DEBT_TEXT,
  NOT_FOUND_TEXT,
  paidText,
  REVIEW_TEXT,
  type ReceiptChoice,
} from "./receipt-messages.ts";
import type { ReceiptFile } from "./telegram-file.ts";

export interface ReceiptOptions {
  amount: number;
  currency: string;
  list: ChoiceOption[];
  all: ChoiceOption | null;
}

export interface ReceiptPatch {
  /** Omitted: keep the current status. The database never changes a closed receipt. */
  status?: string;
  reason?: string;
  ocr_text?: string;
  amounts?: number[];
  amount_shown?: number;
  options?: ReceiptOptions;
  question_message_id?: number;
}

export interface ReceiptRow {
  id: string;
  status: string;
  telegram_user_id: number | null;
  player_id: string | null;
  options: ReceiptOptions | null;
  question_message_id: number | null;
}

export interface ReceiptDeps {
  findPlayer(userId: number, username: string | null): Promise<string | null>;
  save(r: {
    chat_id: number;
    message_id: number;
    user_id: number;
    player_id: string | null;
    file: ReceiptFile;
  }): Promise<{ id: string; created: boolean; duplicate: boolean }>;
  /** → receipt_update */
  update(id: string, patch: ReceiptPatch): Promise<void>;
  /** → receipt_apply; false (or a throw) when it could not be applied. */
  apply(id: string, items: PayItem[], status: "auto_paid" | "paid_by_choice", amount: number): Promise<boolean>;
  debts(playerId: string): Promise<PlayerDebt[]>;
  readText(file: ReceiptFile): Promise<{ text: string } | { error: string }>;
  reply(text: string, keyboard?: InlineKeyboard): Promise<{ message_id: number }>;
  editQuestion(messageId: number, text: string): Promise<void>;
}

async function tryApply(
  deps: ReceiptDeps,
  id: string,
  items: PayItem[],
  status: "auto_paid" | "paid_by_choice",
  amount: number,
): Promise<boolean> {
  try {
    return await deps.apply(id, items, status, amount);
  } catch (err) {
    console.warn("receipt apply:", err);
    return false;
  }
}

function lines(items: PayItem[], debts: PlayerDebt[]) {
  return items.map((i) => {
    const d = debts.find((x) => x.participant_id === i.participant_id)!;
    return { game_date: d.game_date, add: i.add, remaining_before: d.remaining, close: i.close };
  });
}

export async function handleReceipt(
  deps: ReceiptDeps,
  msg: { chat_id: number; message_id: number; from_id: number; username: string | null; file: ReceiptFile },
): Promise<void> {
  let playerId: string | null = null;
  let lookupError: unknown = null;
  try {
    playerId = await deps.findPlayer(msg.from_id, msg.username);
  } catch (err) {
    lookupError = err;
  }
  const saved = await deps.save({
    chat_id: msg.chat_id,
    message_id: msg.message_id,
    user_id: msg.from_id,
    player_id: playerId,
    file: msg.file,
  });
  if (!saved.created) return; // Telegram retried the webhook
  const id = saved.id;
  try {
    if (lookupError) throw lookupError;
    await process(deps, id, playerId, saved.duplicate, msg.file);
  } catch (err) {
    // Whatever broke, the receipt must reach the admin, not stay «new».
    console.error("receipt:", err);
    const why = err instanceof Error ? err.message : String(err);
    await deps.update(id, { status: "needs_review", reason: `Ошибка обработки: ${why}` });
    await deps.reply(REVIEW_TEXT);
  }
}

async function process(
  deps: ReceiptDeps,
  id: string,
  playerId: string | null,
  duplicate: boolean,
  file: ReceiptFile,
): Promise<void> {
  if (!playerId) {
    await deps.update(id, { status: "needs_review", reason: "Незнакомый отправитель в Telegram" });
    await deps.reply(NOT_FOUND_TEXT);
    return;
  }
  if (duplicate) {
    await deps.update(id, { status: "needs_review", reason: "Этот чек уже присылали" });
    await deps.reply(DUPLICATE_TEXT);
    return;
  }

  const debts = await deps.debts(playerId);
  if (debts.length === 0) {
    await deps.update(id, { status: "no_debt" });
    await deps.reply(NO_DEBT_TEXT);
    return;
  }

  const read = await deps.readText(file);
  if ("error" in read) {
    await deps.update(id, { status: "needs_review", reason: `Не удалось прочитать чек: ${read.error}` });
    await deps.reply(NO_AMOUNT_TEXT);
    return;
  }
  const amounts = parseAmounts(read.text);
  await deps.update(id, { status: "new", ocr_text: read.text, amounts });

  const result = matchReceipt(amounts, debts);
  const currency = debts[0].currency;
  switch (result.kind) {
    case "no_debt": // not reachable: debts checked above
    case "review":
      await deps.update(id, { status: "needs_review", reason: result.kind === "review" ? result.reason : "Нет долгов" });
      await deps.reply(NO_AMOUNT_TEXT);
      return;
    case "paid": {
      if (await tryApply(deps, id, result.items, "auto_paid", result.amount)) {
        await deps.reply(paidText(lines(result.items, debts), currency));
      } else {
        await deps.update(id, { status: "needs_review", reason: "Не удалось отметить оплату" });
        await deps.reply(REVIEW_TEXT);
      }
      return;
    }
    case "ask": {
      const options: ReceiptOptions = { amount: result.amount, currency, list: result.options, all: result.all };
      // Options are stored before the buttons appear, so a quick tap finds them.
      await deps.update(id, { status: "awaiting_choice", amount_shown: result.amount, options });
      const q = await deps.reply(askText(result.amount, currency), askKeyboard(id, result.options, result.all, currency));
      // No status here: a quick tap may already have paid it.
      await deps.update(id, { question_message_id: q.message_id });
      return;
    }
  }
}

/** A tap on a «За что оплата?» button. Returns the short toast text. */
export async function handleReceiptChoice(
  deps: ReceiptDeps & { loadReceipt(id: string): Promise<ReceiptRow | null> },
  cb: { receiptId: string; choice: ReceiptChoice; from_id: number; message_id: number },
): Promise<string> {
  const r = await deps.loadReceipt(cb.receiptId);
  if (!r) return "Чек не найден";
  if (r.telegram_user_id !== cb.from_id) return "Это не твой чек";
  if (r.status !== "awaiting_choice" || !r.options || !r.player_id) return "Уже обработано";
  const messageId = r.question_message_id ?? cb.message_id;

  if (cb.choice === "other" || cb.choice === "wrong") {
    const reason = cb.choice === "other" ? "Игрок: оплата за другого игрока" : "Игрок: сумма в чеке не та";
    await deps.update(r.id, { status: "needs_review", reason });
    await deps.editQuestion(messageId, REVIEW_TEXT);
    return "Передал админу";
  }

  const chosen = cb.choice === "all" ? r.options.all : r.options.list[cb.choice];
  if (!chosen) return "Нет такого варианта";

  const current = await deps.debts(r.player_id);
  const res = applyChoice(r.options.amount, chosen, current);
  if (res.kind === "already_paid") {
    await deps.update(r.id, { status: "needs_review", reason: "Игра уже оплачена к моменту ответа" });
    await deps.editQuestion(messageId, ALREADY_PAID_TEXT);
    return "Уже оплачено";
  }
  if (await tryApply(deps, r.id, res.items, "paid_by_choice", r.options.amount)) {
    await deps.editQuestion(messageId, paidText(lines(res.items, current), r.options.currency));
    return "Готово";
  }
  // Another tap got there first: its answer stands.
  const now = await deps.loadReceipt(r.id);
  if (now && now.status !== "awaiting_choice") return "Уже обработано";
  await deps.update(r.id, { status: "needs_review", reason: "Не удалось отметить оплату" });
  await deps.editQuestion(messageId, REVIEW_TEXT);
  return "Передал админу";
}
