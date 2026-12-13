/* Texts and buttons for «confirm login on the site» in the bot DM (pure: unit-tested with vitest). */
import type { InlineKeyboard } from "./bot-messages.ts";

const CHALLENGE = /^[A-Za-z0-9_-]{1,60}$/;
const ANSWER = /^me_(yes|no):([A-Za-z0-9_-]{1,60})$/;

export type CheckResult =
  | { result: "ask"; player_name: string }
  | { result: "not_yours" }
  | { result: "linked_to_other"; other_player_name: string }
  | { result: "expired" };

export type AnswerResult =
  | { result: "confirmed"; player_name: string }
  | { result: "declined" }
  | { result: "linked_to_other"; other_player_name: string }
  | { result: "expired" };

const EXPIRED_TEXT = "Ссылка устарела, нажми «Подтвердить» на сайте ещё раз.";
const linkedToOther = (other: string) => `Этот профиль не твой. Ты у нас записан как ${other}.`;

/** `/start me_<challenge>` → challenge, anything else → null. */
export function parseIdentityStart(match: string): string | null {
  if (!match.startsWith("me_")) return null;
  const challenge = match.slice(3);
  return CHALLENGE.test(challenge) ? challenge : null;
}

export function identityKeyboard(challenge: string): InlineKeyboard {
  return {
    inline_keyboard: [[
      { text: "Да, это я", callback_data: `me_yes:${challenge}` },
      { text: "Нет", callback_data: `me_no:${challenge}` },
    ]],
  };
}

export function parseIdentityAnswer(data: string): { challenge: string; yes: boolean } | null {
  const m = ANSWER.exec(data);
  return m ? { challenge: m[2], yes: m[1] === "yes" } : null;
}

export function identityCheckReply(r: CheckResult, challenge: string): { text: string; keyboard?: InlineKeyboard } {
  switch (r.result) {
    case "ask":
      return { text: `Подтвердить вход на сайте как ${r.player_name}?`, keyboard: identityKeyboard(challenge) };
    case "not_yours":
      return { text: "Этот профиль не твой." };
    case "linked_to_other":
      return { text: linkedToOther(r.other_player_name) };
    case "expired":
      return { text: EXPIRED_TEXT };
  }
}

export function identityAnswerReply(r: AnswerResult): string {
  switch (r.result) {
    case "confirmed":
      return `Готово, ${r.player_name}! Возвращайся на сайт.`;
    case "declined":
      return "Хорошо, вход отменён.";
    case "linked_to_other":
      return linkedToOther(r.other_player_name);
    case "expired":
      return EXPIRED_TEXT;
  }
}
