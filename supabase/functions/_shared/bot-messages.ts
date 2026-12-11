/* Pure texts and buttons for the Telegram bot (no Deno APIs: unit-tested with vitest). */
import { displayName, formatDateHeading, ratingDeadline } from "./telegram-message.ts";
import { mapCurrencyLabel } from "./telegram-payments.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MONTHS_SHORT = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"];

export type InlineButton = { text: string; callback_data: string } | { text: string; url: string };

export interface InlineKeyboard {
  inline_keyboard: InlineButton[][];
}

/** «Иду / Не иду» under a reminder. `p` marks the image variant (it has the payment line). */
export function rsvpKeyboard(gameId: string, withPayment: boolean): InlineKeyboard {
  const suffix = withPayment ? ":p" : "";
  return {
    inline_keyboard: [[
      { text: "✅ Иду", callback_data: `rsvp:${gameId}:in${suffix}` },
      { text: "❌ Не иду", callback_data: `rsvp:${gameId}:out${suffix}` },
    ]],
  };
}

export function parseRsvpData(
  data: string,
): { gameId: string; going: boolean; withPayment: boolean } | null {
  const [kind, gameId, dir, flag] = data.split(":");
  if (kind !== "rsvp" || !UUID.test(gameId ?? "") || (dir !== "in" && dir !== "out")) return null;
  return { gameId, going: dir === "in", withPayment: flag === "p" };
}

export interface RsvpResult {
  result: "joined" | "already" | "waitlist" | "left" | "marked" | "closed" | "not_found";
  position?: number;
  promoted_name?: string;
  promoted_username?: string | null;
  /** The bot added this person to the players list just now. */
  created?: boolean;
}

/** Popup text after a tap. */
export function rsvpAnswer(r: RsvpResult): string {
  switch (r.result) {
    case "joined":
      return r.created ? "Привет! Добавил тебя в список игроков и записал ✅" : "Записал! Ты в составе ✅";
    case "waitlist":
      return r.created
        ? `Привет! Добавил тебя в список игроков. Мест нет — ты в резерве №${r.position}`
        : `Мест нет — ты в резерве №${r.position}`;
    case "already":
      return r.position ? `Ты уже в резерве №${r.position}` : "Ты уже в списке";
    case "left":
      return "Понял, ты не идёшь";
    case "marked":
      return "Отметка уже стоит — напиши админу";
    case "closed":
      return "Запись закрыта";
    case "not_found":
      // Only «Не иду» from someone who isn't in the players list.
      return "Тебя и так нет в списке этой игры 👌";
  }
}

function mention(fullName: string, username: string | null | undefined): string {
  const nick = username?.trim().replace(/^@/, "");
  return nick ? `@${nick}` : fullName.trim();
}

export function buildPromotedMessage(fullName: string, username: string | null, gameDate: string): string {
  return `${mention(fullName, username)}, освободилось место — ты в основном составе на ${formatDateHeading(gameDate)} 🏐`;
}

/** Next-morning list of attended players who have not rated yet. */
export function buildNudgeMessage(
  game: { id: string; game_date: string; title: string | null },
  missing: { full_name: string; telegram_username: string | null }[],
  publicAppUrl: string,
): string {
  const base = publicAppUrl.replace(/\/$/, "");
  const lines: string[] = [];
  const title = game.title?.trim();
  if (title) lines.push(title, "");
  lines.push(`⏰ Ещё не оценили игру ${formatDateHeading(game.game_date)}:`);
  for (const p of missing) lines.push(mention(p.full_name, p.telegram_username));
  lines.push("", `Это пара минут, ссылка работает до конца ${ratingDeadline(game.game_date)}.`, `👉 ${base}/games/${game.id}/rate`);
  return lines.join("\n");
}

function formatAmount(amount: number): string {
  return String(Math.ceil(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function shortDate(isoDate: string): string {
  const [, m, d] = isoDate.split("-").map(Number);
  return `${d} ${MONTHS_SHORT[m - 1]}`;
}

export interface DebtLine {
  full_name: string;
  telegram_username: string | null;
  amount: number;
  currency: string;
  game_date: string;
}

export function buildDebtsMessage(items: DebtLine[]): string {
  return [
    "💸 Напоминание об оплате",
    "",
    ...items.map(
      (d) =>
        `${mention(d.full_name, d.telegram_username)} — ${formatAmount(d.amount)} ${mapCurrencyLabel(d.currency)} (${shortDate(d.game_date)})`,
    ),
  ].join("\n");
}

// keep displayName re-exported for callers that build lists
export { displayName };

/** Splits a long message by lines so every part fits Telegram's 4096 limit. */
export function splitMessage(text: string, limit = 4000): string[] {
  const parts: string[] = [];
  let cur = "";
  for (const line of text.split("\n")) {
    const next = cur ? `${cur}\n${line}` : line;
    if (next.length > limit && cur) {
      parts.push(cur);
      cur = line.slice(0, limit);
    } else {
      cur = next.slice(0, limit);
    }
  }
  if (cur) parts.push(cur);
  return parts;
}

export interface GameFacts {
  game_date: string;
  /** "21:00 – 23:00", "21:00" or "" when not set yet. */
  time: string;
  /** Venue name or null when not set yet. */
  venue: string | null;
  cancelled?: boolean;
}

/**
 * Short reply to the pinned reminder after the date, time or place changed.
 * Null when none of them changed.
 */
export function buildChangeMessage(after: GameFacts, before: GameFacts): string | null {
  if (after.cancelled && !before.cancelled) {
    return `❌ Игра ${formatDateHeading(after.game_date)} отменена`;
  }
  const lines: string[] = [];
  if (after.game_date !== before.game_date) {
    lines.push(`📅 ${formatDateHeading(after.game_date)} (было: ${formatDateHeading(before.game_date)})`);
  }
  if (after.time !== before.time) {
    lines.push(`🕘 ${after.time || "время уточним"} (было: ${before.time || "время уточним"})`);
  }
  if ((after.venue ?? "") !== (before.venue ?? "")) {
    lines.push(`📍 ${after.venue || "место уточним"} (было: ${before.venue || "место уточним"})`);
  }
  if (lines.length === 0) return null;
  return [`📌 Изменения в игре ${formatDateHeading(after.game_date)}:`, ...lines].join("\n");
}

/** /chatid is a setup tool: answered only in a group, only to its admins. */
export function chatIdAllowed(chatType: string, memberStatus: string): boolean {
  return (chatType === "group" || chatType === "supergroup")
    && (memberStatus === "administrator" || memberStatus === "creator");
}
