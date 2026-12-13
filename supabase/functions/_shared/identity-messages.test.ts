import { describe, expect, it } from "vitest";
import {
  identityAnswerReply,
  identityCheckReply,
  identityKeyboard,
  parseIdentityAnswer,
  parseIdentityStart,
  shouldEditAnswer,
} from "./identity-messages.ts";

const CHALLENGE = "Ab3_-xYz09Ab3_-xYz09Qw"; // 22 chars

describe("parseIdentityStart", () => {
  it("extracts the challenge", () => {
    expect(parseIdentityStart("me_abc-_9")).toBe("abc-_9");
  });
  it("rejects other payloads", () => {
    expect(parseIdentityStart("pay")).toBeNull();
    expect(parseIdentityStart("me_")).toBeNull();
    expect(parseIdentityStart("me_a b")).toBeNull();
    expect(parseIdentityStart("me_" + "a".repeat(41))).toBeNull();
    expect(parseIdentityStart("me_" + "a".repeat(40))).toBe("a".repeat(40));
  });
});

describe("identityKeyboard / parseIdentityAnswer", () => {
  it("round-trips within 64 bytes", () => {
    const [row] = identityKeyboard(CHALLENGE).inline_keyboard;
    expect(row.map((b) => b.text)).toEqual(["Да, это я", "Нет"]);
    const data = row.map((b) => ("callback_data" in b ? b.callback_data : ""));
    expect(data).toEqual([`me_yes:${CHALLENGE}`, `me_no:${CHALLENGE}`]);
    for (const d of data) expect(new TextEncoder().encode(d).length).toBeLessThanOrEqual(64);
    expect(parseIdentityAnswer(data[0])).toEqual({ challenge: CHALLENGE, yes: true });
    expect(parseIdentityAnswer(data[1])).toEqual({ challenge: CHALLENGE, yes: false });
  });
  it("ignores foreign callbacks", () => {
    expect(parseIdentityAnswer("rc:x")).toBeNull();
    expect(parseIdentityAnswer("me_yes:")).toBeNull();
    expect(parseIdentityAnswer("me_yes:a b")).toBeNull();
    expect(parseIdentityAnswer("me_yes:" + "a".repeat(41))).toBeNull();
  });
});

describe("replies", () => {
  it("ask has a keyboard, others do not", () => {
    const ask = identityCheckReply({ result: "ask", player_name: "Аня" }, CHALLENGE);
    expect(ask.text).toBe("Подтвердить вход на сайте как Аня?");
    expect(ask.keyboard).toEqual(identityKeyboard(CHALLENGE));
    expect(identityCheckReply({ result: "not_yours" }, CHALLENGE)).toEqual({ text: "Этот профиль не твой." });
    expect(identityCheckReply({ result: "linked_to_other", other_player_name: "Боря" }, CHALLENGE)).toEqual({
      text: "Этот профиль не твой. Ты у нас записан как Боря.",
    });
    expect(identityCheckReply({ result: "expired" }, CHALLENGE)).toEqual({
      text: "Ссылка устарела, нажми «Подтвердить» на сайте ещё раз.",
    });
  });
  it("answers", () => {
    expect(identityAnswerReply({ result: "confirmed", player_name: "Аня" })).toBe("Готово, Аня! Возвращайся на сайт.");
    expect(identityAnswerReply({ result: "declined" })).toBe("Хорошо, вход отменён.");
    expect(identityAnswerReply({ result: "linked_to_other", other_player_name: "Боря" })).toBe(
      "Этот профиль не твой. Ты у нас записан как Боря.",
    );
    expect(identityAnswerReply({ result: "expired" })).toBe("Ссылка устарела, нажми «Подтвердить» на сайте ещё раз.");
  });
});

describe("shouldEditAnswer", () => {
  it("edits the message for a real answer, not for expired (a repeated tap keeps «Готово…»)", () => {
    expect(shouldEditAnswer({ result: "confirmed", player_name: "Аня" })).toBe(true);
    expect(shouldEditAnswer({ result: "declined" })).toBe(true);
    expect(shouldEditAnswer({ result: "linked_to_other", other_player_name: "Боря" })).toBe(true);
    expect(shouldEditAnswer({ result: "expired" })).toBe(false);
  });
});
