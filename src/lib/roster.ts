/**
 * Pure helpers behind the tap-list game screen: who is listed, how the
 * counters are computed, and what a single tap writes.
 */
import type {
  GameDetail,
  GameParticipantUpdate,
  ParticipantWithPlayer,
} from "@/types/domain";
import {
  defaultBillableForStatus,
  isGoing,
  isParticipantBillable,
  playedTimeLabel,
  type CostBreakdown,
} from "./payments";

export type RosterFilter = "all" | "unpaid" | "absent" | "reserve";

export interface RosterRow {
  participant: ParticipantWithPlayer;
  initials: string;
  teamName: string | null;
  isHere: boolean;
  isPaid: boolean;
  isCancelled: boolean;
  owed: number;
  caption: string;
}

export function initials(fullName: string): string {
  return fullName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

export function currencyLabel(code: string): string {
  return code === "KGS" ? "сом" : code;
}

/** "1 200 сом" with a non-breaking thousands separator. */
export function formatMoney(amount: number, currency: string): string {
  const n = Math.round(amount * 100) / 100;
  return `${n.toLocaleString("ru-RU", { maximumFractionDigits: 2 }).replace(/\s/g, " ")} ${currencyLabel(currency)}`;
}

function isUnpaid(p: ParticipantWithPlayer): boolean {
  return isParticipantBillable(p) && !p.has_paid;
}

function isAbsent(p: ParticipantWithPlayer): boolean {
  return p.status !== "attended" && p.status !== "cancelled" && p.status !== "waitlist";
}

/** Reserve in queue order (first come, first promoted). */
function reserveQueue(ps: ParticipantWithPlayer[]): ParticipantWithPlayer[] {
  return ps
    .filter((p) => p.status === "waitlist")
    .sort((a, b) => (a.waitlisted_at ?? a.created_at).localeCompare(b.waitlisted_at ?? b.created_at));
}

const SORT_RANK: Partial<Record<ParticipantWithPlayer["status"], number>> = { waitlist: 1, cancelled: 2 };

export function buildRoster(
  game: GameDetail,
  breakdown: CostBreakdown,
  filter: RosterFilter,
): RosterRow[] {
  const currency = game.venue?.currency ?? "KGS";
  const owedById = new Map(
    breakdown.participants.map((r) => [r.participant_id, r.owed_amount]),
  );
  // Paid less than the share (e.g. the share grew after someone dropped out).
  const leftById = new Map(
    breakdown.participants.map((r) => [r.participant_id, r.remaining_amount]),
  );
  // Caption: the latest created team the player is in (teams are variants).
  const teamName = new Map<string, string>();
  const newestFirst = [...game.teams].sort(
    (a, b) => b.created_at.localeCompare(a.created_at) || b.sort_order - a.sort_order,
  );
  for (const t of newestFirst) for (const id of t.members) if (!teamName.has(id)) teamName.set(id, t.name);
  const queue = reserveQueue(game.participants);
  const reservePos = new Map(queue.map((p, i) => [p.id, i + 1]));

  return game.participants
    .filter((p) => {
      if (filter === "unpaid") return p.status !== "cancelled" && isUnpaid(p);
      if (filter === "absent") return isAbsent(p);
      if (filter === "reserve") return p.status === "waitlist";
      return true;
    })
    .sort((a, b) => {
      const ra = SORT_RANK[a.status] ?? 0;
      const rb = SORT_RANK[b.status] ?? 0;
      if (ra !== rb) return ra - rb;
      if (a.status === "waitlist") return reservePos.get(a.id)! - reservePos.get(b.id)!;
      return a.player.full_name.localeCompare(b.player.full_name, "ru");
    })
    .map((p) => {
      const owed = owedById.get(p.id) ?? 0;
      const left = leftById.get(p.id) ?? 0;
      const team = teamName.get(p.player_id) ?? null;
      let payPart: string;
      if (p.status === "waitlist") payPart = `в резерве №${reservePos.get(p.id)}`;
      else if (p.has_paid && isParticipantBillable(p) && left > 0)
        payPart = `доплатить ${formatMoney(left, currency)}`;
      else if (p.has_paid) payPart = "оплатил";
      else if (p.status === "cancelled") payPart = "отказался";
      else if (p.status === "absent") payPart = "не пришёл";
      else if (!isParticipantBillable(p)) payPart = "не платит";
      else if (owed > 0 && left < owed) payPart = `должен ${formatMoney(left, currency)} из ${formatMoney(owed, currency)}`;
      else if (owed > 0) payPart = `должен ${formatMoney(owed, currency)}`;
      else payPart = "не оплатил";
      // Left early or came late: the share is smaller, say why.
      const time = isGoing(p.status)
        ? playedTimeLabel(p.played_minutes, breakdown.game_duration_minutes)
        : null;
      return {
        participant: p,
        initials: initials(p.player.full_name),
        teamName: team,
        isHere: p.status === "attended",
        isPaid: p.has_paid,
        isCancelled: p.status === "cancelled",
        owed,
        caption: [time, payPart, team].filter(Boolean).join(" · "),
      };
    });
}

export function rosterCounts(game: GameDetail): {
  here: number;
  expected: number;
  paid: number;
  billable: number;
  unpaid: number;
  absent: number;
  reserve: number;
} {
  const ps = game.participants;
  const billable = ps.filter((p) => isParticipantBillable(p));
  return {
    here: ps.filter((p) => p.status === "attended").length,
    expected: ps.filter((p) => isGoing(p.status)).length,
    paid: billable.filter((p) => p.has_paid).length,
    billable: billable.length,
    unpaid: billable.filter((p) => !p.has_paid).length,
    absent: ps.filter(isAbsent).length,
    reserve: ps.filter((p) => p.status === "waitlist").length,
  };
}

/** The per-person amount when every billable share is equal, else null. */
export function equalShare(breakdown: CostBreakdown): number | null {
  if (breakdown.total_cost == null) return null;
  const owed = breakdown.participants
    .filter((r) => r.is_billable)
    .map((r) => r.owed_amount);
  if (owed.length === 0 || owed[0] <= 0) return null;
  return owed.every((v) => v === owed[0]) ? owed[0] : null;
}

export function nextAttendPatch(p: ParticipantWithPlayer): GameParticipantUpdate {
  const status = p.status === "attended" ? "confirmed" : "attended";
  return { status, is_billable: defaultBillableForStatus(status) };
}

export function nextPaidPatch(
  p: ParticipantWithPlayer,
  owed: number,
): GameParticipantUpdate {
  if (p.has_paid) {
    return { has_paid: false, paid_amount: null, payment_method: null };
  }
  const patch: GameParticipantUpdate = { has_paid: true };
  if (p.paid_amount == null && owed > 0) patch.paid_amount = owed;
  if (p.payment_method == null) patch.payment_method = "cash";
  return patch;
}

/**
 * Whether the money card can show real numbers:
 * - no_cost: total cost not set
 * - no_time: cost set but the game has no end time, so nobody owes anything yet
 */
export function moneyState(breakdown: CostBreakdown): "ok" | "no_cost" | "no_time" {
  if (breakdown.total_cost == null) return "no_cost";
  if (breakdown.game_duration_minutes == null) return "no_time";
  return "ok";
}
