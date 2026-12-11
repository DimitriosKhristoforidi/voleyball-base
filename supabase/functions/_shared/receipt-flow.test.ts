import { describe, expect, it } from "vitest";
import { handleReceipt, handleReceiptChoice, type ReceiptDeps, type ReceiptRow } from "./receipt-flow";
import type { PlayerDebt } from "./receipt-debts";
import {
  ALREADY_PAID_TEXT, DUPLICATE_TEXT, NO_AMOUNT_TEXT, NO_DEBT_TEXT, NOT_FOUND_TEXT, REVIEW_TEXT,
} from "./receipt-messages";

const RID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const debt = (id: string, game_date: string, remaining: number): PlayerDebt => ({
  participant_id: id, game_id: `g-${id}`, game_date, remaining, per_person: remaining, currency: "сом", past: true,
});
const file = { file_id: "f", file_unique_id: "u", mime: "image/jpeg", size: 1000 };
const msg = { chat_id: 5, message_id: 10, from_id: 111, username: "anya", file };

function fake(over: Partial<ReceiptDeps> & { row?: ReceiptRow | null } = {}) {
  const log: { updates: unknown[]; applies: unknown[]; replies: unknown[]; edits: unknown[] } = { updates: [], applies: [], replies: [], edits: [] };
  const deps: ReceiptDeps & { loadReceipt(id: string): Promise<ReceiptRow | null> } = {
    findPlayer: async () => "p1",
    save: async () => ({ id: RID, created: true, duplicate: false }),
    update: async (id, patch) => { log.updates.push(patch); },
    apply: async (id, items, status, amount) => { log.applies.push({ items, status, amount }); return true; },
    debts: async () => [debt("a", "2026-12-12", 480)],
    readText: async () => ({ text: "Сумма 480 сом" }),
    reply: async (text, keyboard) => { log.replies.push({ text, keyboard }); return { message_id: 77 }; },
    editQuestion: async (messageId, text) => { log.edits.push({ messageId, text }); },
    loadReceipt: async () => over.row ?? null,
    ...over,
  };
  return { deps, log };
}

describe("handleReceipt", () => {
  it("unknown sender: saved without a player, to review", async () => {
    const { deps, log } = fake({ findPlayer: async () => null });
    await handleReceipt(deps, msg);
    expect(log.updates).toEqual([{ status: "needs_review", reason: "Незнакомый отправитель в Telegram" }]);
    expect(log.replies).toEqual([{ text: NOT_FOUND_TEXT, keyboard: undefined }]);
  });

  it("webhook retry: nothing happens twice", async () => {
    const { deps, log } = fake({ save: async () => ({ id: RID, created: false, duplicate: false }) });
    await handleReceipt(deps, msg);
    expect([log.updates, log.applies, log.replies]).toEqual([[], [], []]);
  });

  it("same picture again: review, not paid", async () => {
    const { deps, log } = fake({ save: async () => ({ id: RID, created: true, duplicate: true }) });
    await handleReceipt(deps, msg);
    expect(log.updates).toEqual([{ status: "needs_review", reason: "Этот чек уже присылали" }]);
    expect(log.applies).toEqual([]);
    expect(log.replies[0]).toMatchObject({ text: DUPLICATE_TEXT });
  });

  it("no debts: no_debt, OCR not needed", async () => {
    let read = false;
    const { deps, log } = fake({ debts: async () => [], readText: async () => { read = true; return { text: "" }; } });
    await handleReceipt(deps, msg);
    expect(read).toBe(false);
    expect(log.updates).toEqual([{ status: "no_debt" }]);
    expect(log.replies[0]).toMatchObject({ text: NO_DEBT_TEXT });
  });

  it("OCR failed: review with the reason", async () => {
    const { deps, log } = fake({ readText: async () => ({ error: "нет ключа OCR" }) });
    await handleReceipt(deps, msg);
    expect(log.updates).toEqual([{ status: "needs_review", reason: "Не удалось прочитать чек: нет ключа OCR" }]);
    expect(log.replies[0]).toMatchObject({ text: NO_AMOUNT_TEXT });
  });

  it("amount matches: paid automatically, the player gets a short answer", async () => {
    const { deps, log } = fake();
    await handleReceipt(deps, msg);
    expect(log.updates).toEqual([{ status: "new", ocr_text: "Сумма 480 сом", amounts: [480] }]);
    expect(log.applies).toEqual([{ items: [{ participant_id: "a", add: 480, close: true }], status: "auto_paid", amount: 480 }]);
    expect(log.replies[0]).toMatchObject({ text: "Отметил оплату: Сб, 12 декабря — 480 сом ✅" });
  });

  it("apply refused: review", async () => {
    const { deps, log } = fake({ apply: async () => { throw new Error("already_paid"); } });
    await handleReceipt(deps, msg);
    expect(log.updates.at(-1)).toEqual({ status: "needs_review", reason: "Не удалось отметить оплату" });
    expect(log.replies[0]).toMatchObject({ text: REVIEW_TEXT });
  });

  it("amount does not fit: asks «За что оплата?» and remembers the options", async () => {
    const { deps, log } = fake({ readText: async () => ({ text: "Сумма 300 сом" }) });
    await handleReceipt(deps, msg);
    expect(log.applies).toEqual([]);
    expect(log.replies[0]).toMatchObject({ text: "В чеке вижу 300 сом. За что оплата?" });
    expect(log.updates[1]).toMatchObject({
      status: "awaiting_choice", amount_shown: 300,
      options: { amount: 300, currency: "сом", list: [{ participant_ids: ["a"] }], all: null },
    });
    expect(log.updates[2]).toEqual({ question_message_id: 77 });
  });
});

describe("handleReceiptChoice", () => {
  const row: ReceiptRow = {
    id: RID, status: "awaiting_choice", telegram_user_id: 111, player_id: "p1", question_message_id: 77,
    options: { amount: 300, currency: "сом", list: [{ participant_ids: ["a"], label_date: "2026-12-12", remaining: 480 }], all: null },
  };
  const cb = (choice: number | "all" | "other" | "wrong", from_id = 111) => ({ receiptId: RID, choice, from_id, message_id: 77 });

  it("someone else's receipt: nothing happens", async () => {
    const { deps, log } = fake({ row });
    expect(await handleReceiptChoice(deps, cb(0, 999))).toBe("Это не твой чек");
    expect([log.applies, log.edits]).toEqual([[], []]);
  });

  it("already answered: nothing happens", async () => {
    const { deps, log } = fake({ row: { ...row, status: "paid_by_choice" } });
    expect(await handleReceiptChoice(deps, cb(0))).toBe("Уже обработано");
    expect(log.applies).toEqual([]);
  });

  it("partial payment for the chosen game", async () => {
    const { deps, log } = fake({ row });
    expect(await handleReceiptChoice(deps, cb(0))).toBe("Готово");
    expect(log.applies).toEqual([{ items: [{ participant_id: "a", add: 300, close: false }], status: "paid_by_choice", amount: 300 }]);
    expect(log.edits).toEqual([{ messageId: 77, text: "Отметил 300 из 480 за Сб, 12 декабря, осталось 180" }]);
  });

  it("the game got paid meanwhile: review", async () => {
    const { deps, log } = fake({ row, debts: async () => [] });
    await handleReceiptChoice(deps, cb(0));
    expect(log.updates).toEqual([{ status: "needs_review", reason: "Игра уже оплачена к моменту ответа" }]);
    expect(log.edits).toEqual([{ messageId: 77, text: ALREADY_PAID_TEXT }]);
  });

  it("«за другого» and «сумма не та» go to the admin", async () => {
    for (const [choice, reason] of [["other", "Игрок: оплата за другого игрока"], ["wrong", "Игрок: сумма в чеке не та"]] as const) {
      const { deps, log } = fake({ row });
      await handleReceiptChoice(deps, cb(choice));
      expect(log.updates).toEqual([{ status: "needs_review", reason }]);
      expect(log.edits).toEqual([{ messageId: 77, text: REVIEW_TEXT }]);
      expect(log.applies).toEqual([]);
    }
  });
});

describe("receipt robustness (final review)", () => {
  it("a crash after saving puts the receipt on the admin's list", async () => {
    const { deps, log } = fake({ debts: async () => { throw new Error("db down"); } });
    await handleReceipt(deps, msg);
    expect(log.updates).toEqual([{ status: "needs_review", reason: "Ошибка обработки: db down" }]);
    expect(log.replies[0]).toMatchObject({ text: REVIEW_TEXT });
  });

  it("player lookup failing still saves the receipt for the admin", async () => {
    const saved: unknown[] = [];
    const { deps, log } = fake({
      findPlayer: async () => { throw new Error("timeout"); },
      save: async (r) => { saved.push(r.player_id); return { id: RID, created: true, duplicate: false }; },
    });
    await handleReceipt(deps, msg);
    expect(saved).toEqual([null]);
    expect(log.updates).toEqual([{ status: "needs_review", reason: "Ошибка обработки: timeout" }]);
  });

  it("storing the question id does not touch the status", async () => {
    const { deps, log } = fake({ readText: async () => ({ text: "Сумма 300 сом" }) });
    await handleReceipt(deps, msg);
    expect(log.updates.at(-1)).toEqual({ question_message_id: 77 });
  });

  it("a second tap that lost the race leaves the paid receipt alone", async () => {
    const row: ReceiptRow = {
      id: RID, status: "awaiting_choice", telegram_user_id: 111, player_id: "p1", question_message_id: 77,
      options: { amount: 480, currency: "сом", list: [{ participant_ids: ["a"], label_date: "2026-12-12", remaining: 480 }], all: null },
    };
    let loads = 0;
    const { deps, log } = fake({
      apply: async () => false,
      loadReceipt: async () => (loads++ === 0 ? row : { ...row, status: "paid_by_choice" }),
    });
    const toast = await handleReceiptChoice(deps, { receiptId: RID, choice: 0, from_id: 111, message_id: 77 });
    expect(toast).toBe("Уже обработано");
    expect(log.updates).toEqual([]);
    expect(log.edits).toEqual([]);
  });
});
