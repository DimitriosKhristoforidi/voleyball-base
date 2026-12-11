// A player's unpaid shares, for matching a payment receipt.
import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";
import {
  computeCeilPerPersonPayment,
  mapCurrencyLabel,
  participantRemaining,
  type BillingGame,
} from "./telegram-payments.ts";

export interface PlayerDebt {
  participant_id: string;
  game_id: string;
  game_date: string;
  /** What is still owed, > 0. */
  remaining: number;
  /** «Оплата по N» of the game: what people usually transfer. */
  per_person: number;
  /** Currency label, e.g. "сом". */
  currency: string;
  /** The game day is today or earlier (Bishkek). */
  past: boolean;
}

export type DebtParticipant = BillingGame["participants_billing"][number] & { player_id: string };

export interface DebtGame extends BillingGame {
  id: string;
  game_date: string;
  status: string;
  currency: string;
  participants_billing: DebtParticipant[];
}

export function debtsFromGames(games: DebtGame[], playerId: string, today: string): PlayerDebt[] {
  const debts: PlayerDebt[] = [];
  for (const g of games) {
    if (g.status === "cancelled") continue;
    for (const p of g.participants_billing) {
      if (p.player_id !== playerId) continue;
      const remaining = participantRemaining(g, p.id);
      if (remaining <= 0) continue;
      debts.push({
        participant_id: p.id,
        game_id: g.id,
        game_date: g.game_date,
        remaining,
        per_person: computeCeilPerPersonPayment(g) ?? Math.ceil(remaining),
        currency: g.currency,
        past: g.game_date <= today,
      });
    }
  }
  return debts.sort((a, b) =>
    a.game_date.localeCompare(b.game_date) || a.participant_id.localeCompare(b.participant_id)
  );
}

export async function loadPlayerDebts(
  admin: SupabaseClient,
  playerId: string,
  today: string,
): Promise<PlayerDebt[]> {
  const { data: mine, error } = await admin
    .from("game_participants")
    .select("game_id")
    .eq("player_id", playerId)
    .eq("has_paid", false);
  if (error) throw error;
  const ids = [...new Set((mine ?? []).map((r) => String(r.game_id)))];
  if (ids.length === 0) return [];
  const { data: games, error: gErr } = await admin
    .from("games")
    .select(
      "id, game_date, status, total_cost, start_time, end_time, venue:venues ( currency ), participants:game_participants ( id, player_id, status, is_billable, played_minutes, has_paid, paid_amount )",
    )
    .in("id", ids);
  if (gErr) throw gErr;
  const rows = (games ?? []).map((g) => {
    const raw = g as unknown as {
      id: string; game_date: string; status: string; total_cost: number | null;
      start_time: string | null; end_time: string | null;
      venue: { currency: string } | { currency: string }[] | null;
      participants: DebtParticipant[];
    };
    const venue = Array.isArray(raw.venue) ? raw.venue[0] : raw.venue;
    return {
      id: raw.id,
      game_date: raw.game_date,
      status: raw.status,
      total_cost: raw.total_cost == null ? null : Number(raw.total_cost),
      start_time: raw.start_time,
      end_time: raw.end_time,
      currency: mapCurrencyLabel(venue?.currency ?? "KGS"),
      participants_billing: raw.participants.map((p) => ({
        ...p,
        paid_amount: p.paid_amount == null ? null : Number(p.paid_amount),
      })),
    } satisfies DebtGame;
  });
  return debtsFromGames(rows, playerId, today);
}
