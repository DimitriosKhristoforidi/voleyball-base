/**
 * «Кто должен»: how much each debt is and one line per player.
 */
import { calculateParticipantPayments } from "./payments";
import { moneyState } from "./roster";
import type { GameDetail, Player, UnpaidParticipant } from "@/types/domain";

/** participant id → what is left to pay; null when the game has no cost or end time yet. */
export type DebtAmounts = Record<string, number | null>;

export function debtAmounts(games: GameDetail[]): DebtAmounts {
  const out: DebtAmounts = {};
  for (const g of games) {
    const breakdown = calculateParticipantPayments(g);
    const known = moneyState(breakdown) === "ok";
    for (const r of breakdown.participants) {
      if (!r.is_billable || r.has_paid) continue;
      out[r.participant_id] = known ? r.remaining_amount : null;
    }
  }
  return out;
}

export interface PlayerDebt {
  player: Player;
  /** Newest game first, like the list they come from. */
  rows: UnpaidParticipant[];
  /** Sum of the known amounts. */
  total: number;
  /** Some game has no amount yet (no cost or end time). */
  unknown: boolean;
}

export function groupDebtsByPlayer(rows: UnpaidParticipant[], amounts: DebtAmounts): PlayerDebt[] {
  const byPlayer = new Map<string, PlayerDebt>();
  for (const r of rows) {
    let d = byPlayer.get(r.player_id);
    if (!d) {
      d = { player: r.player, rows: [], total: 0, unknown: false };
      byPlayer.set(r.player_id, d);
    }
    d.rows.push(r);
    const a = amounts[r.id];
    if (a == null) d.unknown = true;
    else d.total += a;
  }
  for (const d of byPlayer.values()) d.total = Math.round(d.total * 100) / 100;
  return [...byPlayer.values()];
}
