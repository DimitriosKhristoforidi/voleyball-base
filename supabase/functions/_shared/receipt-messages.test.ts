import { describe, expect, it } from "vitest";
import { afterEach } from "vitest";
import type { Api } from "npm:grammy@^1.34.0";
import {
  receiptReplyOptions,
  askKeyboard,
  askText,
  botUsername,
  parseReceiptCallback,
  paidText,
  payLink,
  resetBotUsernameCache,
} from "./receipt-messages";

const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";

describe("receipt messages", () => {
  it("parses receipt buttons and rejects anything else", () => {
    expect(parseReceiptCallback(`rc:${ID}:2`)).toEqual({ receiptId: ID, choice: 2 });
    expect(parseReceiptCallback(`rc:${ID}:all`)).toEqual({ receiptId: ID, choice: "all" });
    expect(parseReceiptCallback(`rc:${ID}:other`)).toEqual({ receiptId: ID, choice: "other" });
    expect(parseReceiptCallback(`rc:${ID}:wrong`)).toEqual({ receiptId: ID, choice: "wrong" });
    expect(parseReceiptCallback(`rc:${ID}:9x`)).toBeNull();
    expect(parseReceiptCallback(`rc:nope:1`)).toBeNull();
    expect(parseReceiptCallback(`rsvp:${ID}:in`)).toBeNull();
  });

  it("question: one button per game, «all», «other», «wrong», all within 64 bytes", () => {
    const kb = askKeyboard(ID, [
      { participant_ids: ["a"], label_date: "2026-12-12", remaining: 480 },
      { participant_ids: ["b"], label_date: "2026-12-16", remaining: 480 },
    ], { participant_ids: ["a", "b"], label_date: "", remaining: 960 }, "сом");
    const buttons = kb.inline_keyboard.map((row) => row[0]);
    expect(buttons.map((b) => b.text)).toEqual([
      "Сб, 12 дек — 480 сом", "Ср, 16 дек — 480 сом", "Все сразу — 960 сом", "За другого игрока", "Сумма не та",
    ]);
    for (const b of buttons) {
      expect("callback_data" in b && new TextEncoder().encode(b.callback_data).length).toBeLessThanOrEqual(64);
      expect("callback_data" in b && parseReceiptCallback(b.callback_data)).toBeTruthy();
    }
  });

  it("question text shows the amount", () => {
    expect(askText(300, "сом")).toBe("В чеке вижу 300 сом. За что оплата?");
  });

  it("paid text: one game, several games, partial", () => {
    expect(paidText([{ game_date: "2026-12-12", add: 480, remaining_before: 480, close: true }], "сом"))
      .toBe("Отметил оплату: Сб, 12 декабря — 480 сом ✅");
    expect(paidText([
      { game_date: "2026-12-05", add: 480, remaining_before: 480, close: true },
      { game_date: "2026-12-12", add: 490, remaining_before: 480, close: true },
    ], "сом")).toBe("Отметил оплату:\nСб, 5 декабря — 480 сом ✅\nСб, 12 декабря — 490 сом ✅");
    expect(paidText([{ game_date: "2026-12-12", add: 300, remaining_before: 480, close: false }], "сом"))
      .toBe("Отметил 300 из 480 за Сб, 12 декабря, осталось 180");
  });

  it("pay link opens a private chat with /start pay", () => {
    expect(payLink("vb_bot")).toBe("https://t.me/vb_bot?start=pay");
  });
});

describe("botUsername", () => {
  const g = globalThis as { Deno?: unknown };
  afterEach(() => {
    resetBotUsernameCache();
    delete g.Deno;
  });
  const api = (getMe: () => Promise<{ username?: string }>) => ({ getMe }) as unknown as Api;

  it("remembers the name after the first success", async () => {
    expect(await botUsername(api(async () => ({ username: "vb_bot" })))).toBe("vb_bot");
    expect(await botUsername(api(async () => { throw new Error("down"); }))).toBe("vb_bot");
  });

  it("falls back to TELEGRAM_BOT_USERNAME, else null", async () => {
    const failing = api(async () => { throw new Error("down"); });
    expect(await botUsername(failing)).toBeNull();
    g.Deno = { env: { get: (n: string) => (n === "TELEGRAM_BOT_USERNAME" ? " @env_bot " : undefined) } };
    expect(await botUsername(failing)).toBe("env_bot");
  });
});

describe("receiptReplyOptions", () => {
  it("answers as a reply to the receipt, even if the receipt was deleted", () => {
    expect(receiptReplyOptions(undefined, 42)).toEqual({
      reply_parameters: { message_id: 42, allow_sending_without_reply: true },
    });
  });
  it("keeps the keyboard", () => {
    const kb = { inline_keyboard: [[{ text: "a", callback_data: "b" }]] };
    expect(receiptReplyOptions(kb, 7)).toEqual({
      reply_markup: kb,
      reply_parameters: { message_id: 7, allow_sending_without_reply: true },
    });
  });
  it("without a receipt message sends a plain message", () => {
    expect(receiptReplyOptions(undefined, undefined)).toEqual({});
  });
});
