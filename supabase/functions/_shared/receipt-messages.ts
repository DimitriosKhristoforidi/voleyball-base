// What the bot says about receipts in a private chat, and its buttons.
import type { Api } from "npm:grammy@^1.34.0";
import type { InlineKeyboard } from "./bot-messages.ts";
import type { ChoiceOption } from "./receipt-match.ts";
import { formatDateHeading } from "./telegram-message.ts";

/**
 * Options for the bot's answer about a receipt: a reply to that receipt (so
 * answers to several receipts in a row are not mixed up), with its buttons.
 */
export function receiptReplyOptions(keyboard: InlineKeyboard | undefined, replyTo: number | undefined) {
  return {
    ...(keyboard ? { reply_markup: keyboard } : {}),
    ...(replyTo != null ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
  };
}

export const START_PAY_TEXT =
  "Пришли сюда фото, скриншот или PDF чека об оплате — я сам отмечу оплату в списке 🧾";
export const NOT_FOUND_TEXT =
  "Не нашёл тебя в списке игроков. Нажми «Иду» под напоминанием в группе или напиши админу. Чек передал админу 👀";
export const NO_DEBT_TEXT = "У тебя нет долгов 👌";
export const REVIEW_TEXT = "Чек получил, передал админу на проверку 👀";
export const NO_AMOUNT_TEXT = "Не смог прочитать сумму в чеке, передал админу 👀";
export const DUPLICATE_TEXT = "Этот чек уже присылали — передал админу на проверку 👀";
export const ALREADY_PAID_TEXT = "Эта игра уже оплачена — передал чек админу 👀";
export const NOT_A_RECEIPT_TEXT = "Я принимаю только чеки: пришли фото, скриншот или PDF 🧾";
export const EXPIRED_TEXT = "Не дождался ответа — передал чек админу 👀";

const DAYS = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
const MONTHS_SHORT = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 480 → "480", 1201.5 → "1 201.5". */
export function formatMoney(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  const [whole, frac] = String(rounded).split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, " ") + (frac ? `.${frac}` : "");
}

function shortHeading(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return `${DAYS[new Date(y, m - 1, d).getDay()]}, ${d} ${MONTHS_SHORT[m - 1]}`;
}

export function payLink(botUsername: string): string {
  return `https://t.me/${botUsername}?start=pay`;
}

export function payButtonRow(botUsername: string): InlineKeyboard["inline_keyboard"][number] {
  return [{ text: "💸 Отправить чек", url: payLink(botUsername) }];
}

let cachedUsername: string | null = null;

/** TELEGRAM_BOT_USERNAME from the function secrets (without @), if set. */
function usernameFromEnv(): string | null {
  const deno = (globalThis as { Deno?: { env: { get(n: string): string | undefined } } }).Deno;
  const v = deno?.env.get("TELEGRAM_BOT_USERNAME")?.trim().replace(/^@/, "");
  return v || null;
}

/**
 * The bot's own @name: getMe once per function instance, remembered after the
 * first success. If Telegram fails, TELEGRAM_BOT_USERNAME; null if neither —
 * callers that redraw a message which had «Отправить чек» must then retry
 * later instead of drawing it without the button.
 */
export async function botUsername(api: Api): Promise<string | null> {
  if (cachedUsername) return cachedUsername;
  try {
    cachedUsername = (await api.getMe()).username ?? null;
  } catch (err) {
    console.warn("botUsername:", err);
  }
  return cachedUsername ?? usernameFromEnv();
}

/** For tests: forget the remembered name. */
export function resetBotUsernameCache(): void {
  cachedUsername = null;
}

export function askText(amount: number, currency: string): string {
  return `В чеке вижу ${formatMoney(amount)} ${currency}. За что оплата?`;
}

export function askKeyboard(
  receiptId: string,
  options: ChoiceOption[],
  all: ChoiceOption | null,
  currency: string,
): InlineKeyboard {
  const rows: InlineKeyboard["inline_keyboard"] = options.map((o, i) => [{
    text: `${shortHeading(o.label_date)} — ${formatMoney(o.remaining)} ${currency}`,
    callback_data: `rc:${receiptId}:${i}`,
  }]);
  if (all) rows.push([{ text: `Все сразу — ${formatMoney(all.remaining)} ${currency}`, callback_data: `rc:${receiptId}:all` }]);
  rows.push([{ text: "За другого игрока", callback_data: `rc:${receiptId}:other` }]);
  rows.push([{ text: "Сумма не та", callback_data: `rc:${receiptId}:wrong` }]);
  return { inline_keyboard: rows };
}

export type ReceiptChoice = number | "all" | "other" | "wrong";

export function parseReceiptCallback(data: string): { receiptId: string; choice: ReceiptChoice } | null {
  const m = /^rc:([^:]+):(\d+|all|other|wrong)$/.exec(data);
  if (!m || !UUID.test(m[1])) return null;
  const choice = /^\d+$/.test(m[2]) ? Number(m[2]) : (m[2] as "all" | "other" | "wrong");
  return { receiptId: m[1], choice };
}

export interface PaidLine {
  game_date: string;
  add: number;
  remaining_before: number;
  close: boolean;
}

export function paidText(lines: PaidLine[], currency: string): string {
  const text = lines.map((l) =>
    l.close
      ? `${formatDateHeading(l.game_date)} — ${formatMoney(l.add)} ${currency} ✅`
      : `Отметил ${formatMoney(l.add)} из ${formatMoney(l.remaining_before)} за ${formatDateHeading(l.game_date)}, осталось ${formatMoney(l.remaining_before - l.add)}`
  );
  if (lines.every((l) => l.close)) {
    return text.length === 1 ? `Отметил оплату: ${text[0]}` : ["Отметил оплату:", ...text].join("\n");
  }
  return text.join("\n");
}
