// The one reminder message per game: what it shows and how it is redrawn.
import type { Api } from "npm:grammy@^1.34.0";
import type { GameRow } from "./game-data.ts";
import { buildReminderMessage } from "./telegram-message.ts";
import { rsvpKeyboard, type InlineKeyboard } from "./bot-messages.ts";
import { CAPTION_LIMIT } from "./telegram-send.ts";
import { payButtonRow } from "./receipt-messages.ts";
import { editKindMismatch, telegramErrorText } from "./telegram-errors.ts";

export interface ReminderContent {
  text: string;
  /** No buttons for a cancelled game. */
  keyboard: InlineKeyboard;
}

/**
 * Text and buttons of the reminder. Under a photo the full list is used while
 * it fits the caption, otherwise counts + link («Список — по ссылке»).
 */
export function reminderContent(
  game: GameRow,
  appUrl: string,
  opts: { photo: boolean; withPayment: boolean; botUsername?: string | null },
): ReminderContent {
  const base = { includePaymentLine: opts.withPayment };
  let text = buildReminderMessage(game, appUrl, base);
  if (opts.photo && text.length > CAPTION_LIMIT) {
    text = buildReminderMessage(game, appUrl, { ...base, compact: true }).slice(0, CAPTION_LIMIT);
  }
  const keyboard: InlineKeyboard = game.status === "cancelled"
    ? { inline_keyboard: [] }
    : rsvpKeyboard(game.id, opts.withPayment);
  // «С QR»: players pay right after reading it, so the receipt button goes here.
  if (game.status !== "cancelled" && opts.withPayment && opts.botUsername) {
    keyboard.inline_keyboard.push(payButtonRow(opts.botUsername));
  }
  return { text, keyboard };
}

/**
 * "switched": the message turned out to be the other kind (text instead of a
 * photo or back), the edit went through the other method — store the new kind.
 */
export type EditOutcome = "edited" | "unchanged" | "gone" | "switched";

async function editAs(
  api: Api,
  chatId: string | number,
  messageId: number,
  photo: boolean,
  content: ReminderContent,
): Promise<void> {
  if (photo) {
    await api.editMessageCaption(chatId, messageId, {
      caption: content.text.slice(0, CAPTION_LIMIT),
      reply_markup: content.keyboard,
    });
  } else {
    await api.editMessageText(chatId, messageId, content.text, {
      reply_markup: content.keyboard,
      link_preview_options: { is_disabled: true },
    });
  }
}

function plainOutcome(err: unknown): EditOutcome | null {
  const msg = telegramErrorText(err);
  if (/message is not modified/i.test(msg)) return "unchanged";
  if (/message to edit not found|MESSAGE_ID_INVALID/i.test(msg)) return "gone";
  return null;
}

/**
 * Redraws the message in place. "gone": it was deleted in the chat. When
 * Telegram says the message has no caption (or no text), tries the other edit
 * method once. Other errors are thrown (see classifyTelegramError).
 */
export async function editReminder(
  api: Api,
  chatId: string | number,
  messageId: number,
  photo: boolean,
  content: ReminderContent,
): Promise<EditOutcome> {
  try {
    await editAs(api, chatId, messageId, photo, content);
    return "edited";
  } catch (err) {
    const outcome = plainOutcome(err);
    if (outcome) return outcome;
    const mismatch = editKindMismatch(err);
    if ((mismatch === "no_caption" && photo) || (mismatch === "no_text" && !photo)) {
      try {
        await editAs(api, chatId, messageId, !photo, content);
        return "switched";
      } catch (err2) {
        const outcome2 = plainOutcome(err2);
        if (outcome2 === "gone") return "gone";
        if (outcome2 === "unchanged") return "switched";
        throw err2;
      }
    }
    throw err;
  }
}
