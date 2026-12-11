import type { ParticipantBillingRow } from "./game-data.ts";

/** What the cost split needs from a game (a GameRow fits). */
export interface BillingCore {
  total_cost: number | null;
  start_time: string | null;
  end_time: string | null;
  participants_billing: ParticipantBillingRow[];
}

/** A game with per-participant payment fields, for debts. */
export interface BillingGame extends BillingCore {
  participants_billing: (ParticipantBillingRow & {
    id: string;
    has_paid: boolean;
    paid_amount: number | null;
  })[];
}

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function diffTimeMinutes(start: string | null, end: string | null): number | null {
  if (!start || !end) return null;
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return null;
  let diff = eh * 60 + em - (sh * 60 + sm);
  if (diff < 0) diff += 24 * 60;
  return diff;
}

function isParticipantBillable(p: {
  status: string;
  is_billable: boolean;
}): boolean {
  if (p.status === "cancelled" || p.status === "absent" || p.status === "waitlist") return false;
  return p.is_billable;
}

function effectivePlayedMinutes(
  participant: { played_minutes: number | null; status: string },
  gameDurationMinutes: number | null,
): number {
  if (participant.played_minutes != null) return participant.played_minutes;
  if (gameDurationMinutes == null) return 0;
  if (
    participant.status === "cancelled" || participant.status === "absent" ||
    participant.status === "waitlist"
  ) {
    return 0;
  }
  return gameDurationMinutes;
}

/** Per-person share (Math.ceil), aligned with proportional cost split in the admin app. */
export function computeCeilPerPersonPayment(game: BillingCore): number | null {
  const totalCost = game.total_cost;
  if (totalCost == null || totalCost <= 0) return null;

  const duration = diffTimeMinutes(game.start_time, game.end_time);
  const billable = game.participants_billing.filter(isParticipantBillable);
  if (billable.length === 0) return null;

  const totalBillableMinutes = billable.reduce(
    (acc, p) => acc + effectivePlayedMinutes(p, duration),
    0,
  );
  if (totalBillableMinutes <= 0) {
    return Math.ceil(totalCost / billable.length);
  }

  const owedAmounts = billable.map((p) => {
    const minutes = effectivePlayedMinutes(p, duration);
    return (totalCost * minutes) / totalBillableMinutes;
  });

  // One line for the group: round up the typical full-session share.
  const typicalOwed = Math.max(...owedAmounts);
  return Math.ceil(typicalOwed);
}

/**
 * What a participant still owes, same formula as calculateParticipantPayments
 * in src/lib/payments.ts (proportional to played minutes). 0 when paid or not billable.
 */
export function participantRemaining(game: BillingGame, participantId: string): number {
  const p = game.participants_billing.find((x) => x.id === participantId);
  if (!p || p.has_paid || !isParticipantBillable(p) || game.total_cost == null) return 0;
  const duration = diffTimeMinutes(game.start_time, game.end_time);
  const total = game.participants_billing
    .filter(isParticipantBillable)
    .reduce((acc, x) => acc + effectivePlayedMinutes(x, duration), 0);
  if (total <= 0) return 0;
  const owed = (game.total_cost * effectivePlayedMinutes(p, duration)) / total;
  return round2(Math.max(0, owed - Number(p.paid_amount ?? 0)));
}

export function mapCurrencyLabel(code: string): string {
  const upper = code.trim().toUpperCase();
  switch (upper) {
    case "KGS":
      return "сом";
    case "RUB":
      return "руб";
    case "KZT":
      return "тг";
    case "USD":
      return "$";
    case "EUR":
      return "€";
    default:
      return upper;
  }
}
