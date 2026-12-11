import { describe, expect, it } from "vitest";
import { calculateParticipantPayments } from "@/lib/payments";
import type { GameDetail } from "@/types/domain";
import {
  participantRemaining,
  type BillingGame,
} from "./telegram-payments";

interface P {
  id: string;
  status: string;
  is_billable: boolean;
  played_minutes: number | null;
  paid_amount: number | null;
  has_paid: boolean;
}

function both(total: number | null, start: string | null, end: string | null, ps: P[]) {
  const server: BillingGame = { total_cost: total, start_time: start, end_time: end, participants_billing: ps };
  const admin = {
    total_cost: total,
    start_time: start,
    end_time: end,
    participants: ps.map((p) => ({ ...p, player_id: `pl-${p.id}`, player: { full_name: p.id } })),
  } as unknown as GameDetail;
  return { server, admin };
}

const p = (id: string, over: Partial<P> = {}): P => ({
  id, status: "confirmed", is_billable: true, played_minutes: null, paid_amount: null, has_paid: false, ...over,
});

const cases = {
  "equal shares": both(3000, "20:00", "22:00", [p("a"), p("b"), p("c")]),
  "different minutes": both(3600, "20:00", "22:00", [p("a"), p("b", { played_minutes: 60 }), p("c", { played_minutes: 90 })]),
  "reserve, absent and not billable": both(2000, "20:00", "22:00", [
    p("a"), p("b", { status: "waitlist" }), p("c", { status: "absent" }), p("d", { is_billable: false }), p("e", { status: "attended" }),
  ]),
  "partly paid and paid": both(1442, "19:30", "21:00", [p("a", { paid_amount: 200 }), p("b", { has_paid: true, paid_amount: 481 }), p("c")]),
  "no time": both(1500, null, null, [p("a"), p("b", { played_minutes: 30 })]),
};

describe("server remaining matches the admin app", () => {
  for (const [name, { server, admin }] of Object.entries(cases)) {
    it(name, () => {
      for (const row of calculateParticipantPayments(admin).participants) {
        const expected = row.has_paid ? 0 : row.remaining_amount;
        expect(participantRemaining(server, row.participant_id), `${name}: ${row.participant_id}`).toBe(expected);
      }
    });
  }
});
