import { describe, expect, it } from "vitest";
import { applyChoice, matchReceipt, type ChoiceOption } from "./receipt-match";
import type { PlayerDebt } from "./receipt-debts";

const debt = (id: string, game_date: string, remaining: number, over: Partial<PlayerDebt> = {}): PlayerDebt => ({
  participant_id: id, game_id: `g-${id}`, game_date, remaining, per_person: Math.ceil(remaining), currency: "сом", past: true, ...over,
});

describe("matchReceipt", () => {
  it("no debts → no_debt", () => {
    expect(matchReceipt([480], [])).toEqual({ kind: "no_debt" });
  });

  it("exact amount closes the debt and records the receipt amount", () => {
    expect(matchReceipt([480], [debt("a", "2026-12-05", 480)])).toEqual({
      kind: "paid", amount: 480, items: [{ participant_id: "a", add: 480, close: true }],
    });
  });

  it("«Оплата по N» closes a smaller share; above N + 1 asks", () => {
    const d = [debt("a", "2026-12-05", 420, { per_person: 481 })];
    expect(matchReceipt([481], d)).toMatchObject({ kind: "paid", amount: 481, items: [{ add: 481 }] });
    expect(matchReceipt([482], d)).toMatchObject({ kind: "paid" });
    expect(matchReceipt([483], d)).toMatchObject({ kind: "ask", amount: 483 });
  });

  it("1 сом below the debt still closes it; more below asks", () => {
    expect(matchReceipt([479], [debt("a", "2026-12-05", 480)])).toMatchObject({ kind: "paid", amount: 479 });
    expect(matchReceipt([300], [debt("a", "2026-12-05", 480)])).toMatchObject({ kind: "ask", amount: 300 });
  });

  it("the sum of all past debts closes them all; the extra goes to the latest game", () => {
    const d = [debt("a", "2026-12-01", 480, { per_person: 485 }), debt("b", "2026-12-05", 480, { per_person: 485 })];
    expect(matchReceipt([960], d)).toEqual({
      kind: "paid", amount: 960,
      items: [{ participant_id: "a", add: 480, close: true }, { participant_id: "b", add: 480, close: true }],
    });
    expect(matchReceipt([970], d)).toMatchObject({
      items: [{ participant_id: "a", add: 480 }, { participant_id: "b", add: 490 }],
    });
  });

  it("a future game is closed only when no past debt matches", () => {
    const future = debt("f", "2026-12-20", 480, { past: false });
    expect(matchReceipt([480], [future])).toMatchObject({ kind: "paid", items: [{ participant_id: "f" }] });
    expect(matchReceipt([480], [debt("p", "2026-12-05", 480), future])).toMatchObject({ items: [{ participant_id: "p" }] });
  });

  it("two past debts of the same amount → the earliest", () => {
    expect(matchReceipt([480], [debt("a", "2026-12-01", 480), debt("b", "2026-12-05", 480)]))
      .toMatchObject({ items: [{ participant_id: "a" }] });
  });

  it("takes the first matching amount from the receipt", () => {
    expect(matchReceipt([5, 480], [debt("a", "2026-12-05", 480)])).toMatchObject({ kind: "paid", amount: 480 });
  });

  it("the amount shown follows the parser's ranking, not the largest number", () => {
    // parseAmounts puts the labelled «Сумма» first; 650 (a balance or an operation code) comes later.
    const d = [debt("a", "2026-12-05", 480), debt("b", "2026-12-20", 480, { past: false })];
    expect(matchReceipt([300, 650], d)).toMatchObject({ kind: "ask", amount: 300 });
  });

  it("asks with at most 6 earliest debts and «all» when there are 2+", () => {
    const d = Array.from({ length: 8 }, (_, i) => debt(`d${i}`, `2026-12-0${i + 1}`, 480));
    const r = matchReceipt([100], d);
    expect(r.kind).toBe("ask");
    if (r.kind !== "ask") return;
    expect(r.options.map((o) => o.participant_ids[0])).toEqual(["d0", "d1", "d2", "d3", "d4", "d5"]);
    expect(r.all).toEqual({ participant_ids: d.map((x) => x.participant_id), label_date: "", remaining: 3840 });
  });

  it("the amount shown is the biggest one that is not above everything owed", () => {
    const d = [debt("a", "2026-12-05", 480)];
    expect(matchReceipt([300, 50000, 200], d)).toMatchObject({ kind: "ask", amount: 300 });
    expect(matchReceipt([50000, 70000], d)).toMatchObject({ kind: "ask", amount: 70000 });
  });

  it("no amount in the receipt → review", () => {
    expect(matchReceipt([], [debt("a", "2026-12-05", 480)])).toEqual({ kind: "review", reason: "Не нашёл сумму в чеке" });
  });
});

describe("applyChoice", () => {
  const a = debt("a", "2026-12-01", 200);
  const b = debt("b", "2026-12-05", 480);
  const one: ChoiceOption = { participant_ids: ["b"], label_date: "2026-12-05", remaining: 480 };
  const all: ChoiceOption = { participant_ids: ["a", "b"], label_date: "", remaining: 680 };

  it("less than the chosen debt → partial payment", () => {
    expect(applyChoice(300, one, [a, b])).toEqual({
      kind: "paid", partial: true, items: [{ participant_id: "b", add: 300, close: false }],
    });
  });

  it("enough for the chosen debt → closed, receipt amount recorded", () => {
    expect(applyChoice(500, one, [a, b])).toEqual({
      kind: "paid", partial: false, items: [{ participant_id: "b", add: 500, close: true }],
    });
  });

  it("«all» with enough money closes every game", () => {
    expect(applyChoice(680, all, [a, b])).toEqual({
      kind: "paid", partial: false,
      items: [{ participant_id: "a", add: 200, close: true }, { participant_id: "b", add: 480, close: true }],
    });
  });

  it("«all» with less money fills games from the earliest", () => {
    expect(applyChoice(300, all, [a, b])).toEqual({
      kind: "paid", partial: true,
      items: [{ participant_id: "a", add: 200, close: true }, { participant_id: "b", add: 100, close: false }],
    });
  });

  it("the chosen game is already paid → already_paid", () => {
    expect(applyChoice(480, one, [a])).toEqual({ kind: "already_paid" });
  });
});
