// Which debts a receipt pays for. Pure: amounts from the receipt + the
// player's debts in, a decision out (spec «Сверка» and «Вопрос»).
import type { PlayerDebt } from "./receipt-debts.ts";

/** One write to a participation: add money, maybe mark it paid. */
export interface PayItem {
  participant_id: string;
  add: number;
  close: boolean;
}

/** A button under «За что оплата?»: one game, or «all» (label_date ""). */
export interface ChoiceOption {
  participant_ids: string[];
  label_date: string;
  remaining: number;
}

export type MatchResult =
  | { kind: "no_debt" }
  | { kind: "paid"; amount: number; items: PayItem[] }
  | { kind: "ask"; amount: number; options: ChoiceOption[]; all: ChoiceOption | null }
  | { kind: "review"; reason: string };

const TOLERANCE = 1;
const MAX_OPTIONS = 6;

const round2 = (n: number) => Math.round(n * 100) / 100;
const upper = (d: PlayerDebt) => Math.max(d.remaining, d.per_person) + TOLERANCE;
const fits = (amount: number, d: PlayerDebt) => amount >= d.remaining - TOLERANCE && amount <= upper(d);

function single(amounts: number[], debts: PlayerDebt[]): MatchResult | null {
  for (const amount of amounts) {
    const d = debts.find((x) => fits(amount, x));
    if (d) return { kind: "paid", amount, items: [{ participant_id: d.participant_id, add: amount, close: true }] };
  }
  return null;
}

/** Every debt gets its remainder, the rest of the money goes to the latest game. */
function closeAll(amount: number, debts: PlayerDebt[]): PayItem[] {
  const items = debts.map((d) => ({ participant_id: d.participant_id, add: d.remaining, close: true }));
  const extra = round2(amount - debts.reduce((s, d) => s + d.remaining, 0));
  if (extra > 0) items[items.length - 1].add = round2(items[items.length - 1].add + extra);
  return items;
}

/** `debts` sorted by game date (as loadPlayerDebts returns them). */
export function matchReceipt(amounts: number[], debts: PlayerDebt[]): MatchResult {
  if (debts.length === 0) return { kind: "no_debt" };
  if (amounts.length === 0) return { kind: "review", reason: "Не нашёл сумму в чеке" };

  const past = debts.filter((d) => d.past);
  const future = debts.filter((d) => !d.past);

  const one = single(amounts, past);
  if (one) return one;

  if (past.length >= 2) {
    const sum = past.reduce((s, d) => s + d.remaining, 0);
    const top = past.reduce((s, d) => s + Math.max(d.remaining, d.per_person), 0) + TOLERANCE;
    const amount = amounts.find((a) => a >= sum - TOLERANCE && a <= top);
    if (amount != null) return { kind: "paid", amount, items: closeAll(amount, past) };
  }

  const ahead = single(amounts, future);
  if (ahead) return ahead;

  const ordered = [...past, ...future];
  const ceiling = ordered.reduce((s, d) => s + Math.max(d.remaining, d.per_person), 0) + TOLERANCE;
  // parseAmounts ranks labelled sums first: the first one in range is the payment,
  // a bigger number further down is likely a balance or an operation code.
  const inRange = amounts.filter((a) => a <= ceiling);
  const amount = inRange.length > 0 ? inRange[0] : Math.max(...amounts);
  return {
    kind: "ask",
    amount,
    options: ordered.slice(0, MAX_OPTIONS).map((d) => ({
      participant_ids: [d.participant_id],
      label_date: d.game_date,
      remaining: d.remaining,
    })),
    all: ordered.length >= 2
      ? {
        participant_ids: ordered.map((d) => d.participant_id),
        label_date: "",
        remaining: round2(ordered.reduce((s, d) => s + d.remaining, 0)),
      }
      : null,
  };
}

/**
 * The player picked an option. `current` = debts loaded again right now, so a
 * game the admin marked paid in the meantime is not paid twice.
 */
export function applyChoice(
  amount: number,
  chosen: ChoiceOption,
  current: PlayerDebt[],
): { kind: "paid"; items: PayItem[]; partial: boolean } | { kind: "already_paid" } {
  const debts = chosen.participant_ids.map((id) => current.find((d) => d.participant_id === id));
  if (debts.some((d) => !d)) return { kind: "already_paid" };
  const list = (debts as PlayerDebt[]).sort((a, b) => a.game_date.localeCompare(b.game_date));
  const owed = list.reduce((s, d) => s + d.remaining, 0);

  if (amount >= owed - TOLERANCE) {
    const items = list.length === 1
      ? [{ participant_id: list[0].participant_id, add: amount, close: true }]
      : closeAll(amount, list);
    return { kind: "paid", partial: false, items };
  }

  let left = amount;
  const items: PayItem[] = [];
  for (const d of list) {
    if (left <= 0) break;
    const add = round2(Math.min(left, d.remaining));
    items.push({ participant_id: d.participant_id, add, close: add >= d.remaining - TOLERANCE });
    left = round2(left - add);
  }
  return { kind: "paid", partial: true, items };
}
