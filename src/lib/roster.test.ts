import { describe, expect, it } from "vitest";
import { calculateParticipantPayments, defaultBillableForStatus, isUnpaidDebt } from "./payments";
import {
  buildRoster,
  currencyLabel,
  equalShare,
  formatMoney,
  moneyState,
  initials,
  nextAttendPatch,
  nextPaidPatch,
  rosterCounts,
} from "./roster";
import type {
  GameDetail,
  ParticipantStatus,
  ParticipantWithPlayer,
} from "@/types/domain";

let n = 0;
function part(
  name: string,
  status: ParticipantStatus,
  over: Partial<ParticipantWithPlayer> = {},
): ParticipantWithPlayer {
  n += 1;
  return {
    id: `gp${n}`,
    game_id: "g",
    player_id: `p${n}`,
    status,
    has_paid: false,
    paid_amount: null,
    payment_method: null,
    is_billable: defaultBillableForStatus(status),
    played_minutes: null,
    attendance_note: null,
    payment_note: null,
    waitlisted_at: null,
    created_at: "",
    updated_at: "",
    player: { id: `p${n}`, full_name: name } as ParticipantWithPlayer["player"],
    ...over,
  };
}

function gameWith(
  participants: ParticipantWithPlayer[],
  over: Partial<GameDetail> = {},
): GameDetail {
  return {
    id: "g",
    title: null,
    game_date: "2026-12-04",
    start_time: "20:00:00",
    end_time: "22:00:00",
    status: "planned",
    venue_id: "v",
    total_cost: 4000,
    cost_source: "manual",
    max_players: null,
    notes: null,
    price_per_player: null,
    telegram_reminder_sent_at: null,
    rating_invite_sent_at: null,
    rating_nudge_sent_at: null,
    tg_message_id: null,
    tg_message_photo: false,
    tg_with_payment: false,
    tg_pinned: false,
    tg_dirty_at: null,
    created_at: "",
    updated_at: "",
    venue: { currency: "KGS" } as GameDetail["venue"],
    teams: [
      { id: "tA", game_id: "g", name: "A", color: "#000", sort_order: 0, created_at: "1", updated_at: "", members: ["pk", "pm"] },
      { id: "tB", game_id: "g", name: "B", color: "#000", sort_order: 1, created_at: "2", updated_at: "", members: ["pk"] },
    ],
    participants,
    ...over,
  };
}

/** 12 participants: 9 attended (8 paid), 1 confirmed, 1 absent, 1 cancelled. */
function standardGame() {
  const ps = [
    ...Array.from({ length: 9 }, (_, i) =>
      part(`Игрок ${String.fromCharCode(1040 + i)}`, "attended", {
        has_paid: i < 8,
        paid_amount: i < 8 ? 400 : null,
      }),
    ),
    part("Ян Подтвердил", "confirmed"),
    part("Борис Пропал", "absent"),
    part("Аарон Отказался", "cancelled"),
  ];
  return gameWith(ps);
}

describe("initials", () => {
  it("takes first letters of two words", () => {
    expect(initials("Алексей Ким")).toBe("АК");
  });
  it("uses one letter for a single word", () => {
    expect(initials("Алексей")).toBe("А");
  });
  it("caps at two letters for long names", () => {
    expect(initials("Александра Константинопольская-Белоусова")).toBe("АК");
  });
});

describe("currencyLabel", () => {
  it("maps KGS to сом and leaves others as code", () => {
    expect(currencyLabel("KGS")).toBe("сом");
    expect(currencyLabel("USD")).toBe("USD");
  });
});

describe("buildRoster", () => {
  it("puts cancelled last and sorts the rest by name", () => {
    const g = standardGame();
    const rows = buildRoster(g, calculateParticipantPayments(g), "all");
    const last = rows[rows.length - 1];
    expect(last.isCancelled).toBe(true);
    expect(last.participant.player.full_name).toBe("Аарон Отказался");
    const names = rows.slice(0, -1).map((r) => r.participant.player.full_name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "ru")));
  });

  it("filter unpaid keeps billable unpaid non-cancelled only", () => {
    const g = standardGame();
    const rows = buildRoster(g, calculateParticipantPayments(g), "unpaid");
    expect(rows.map((r) => r.participant.player.full_name).sort()).toEqual(
      ["Игрок И", "Ян Подтвердил"].sort(),
    );
  });

  it("filter absent keeps not-attended non-cancelled", () => {
    const g = standardGame();
    const rows = buildRoster(g, calculateParticipantPayments(g), "absent");
    expect(rows.map((r) => r.participant.player.full_name).sort()).toEqual(
      ["Борис Пропал", "Ян Подтвердил"].sort(),
    );
  });

  it("builds captions with the latest team and payment state", () => {
    const paidInTeam = part("Алексей Ким", "attended", {
      player_id: "pk",
      has_paid: true,
      paid_amount: 2000,
    });
    const owing = part("Марина Ли", "attended", { player_id: "pm" });
    const notBillable = part("Олег Нет", "confirmed", { is_billable: false });
    const g = gameWith([paidInTeam, owing, notBillable]);
    const rows = buildRoster(g, calculateParticipantPayments(g), "all");
    const cap = (name: string) =>
      rows.find((r) => r.participant.player.full_name === name)!.caption;
    expect(cap("Алексей Ким")).toBe("оплатил · B");
    expect(cap("Марина Ли")).toBe("должен 2\u00a0000 сом · A");
    expect(cap("Олег Нет")).toBe("не платит");
  });

  it("shows what is left to pay when the share grew after paying", () => {
    const under = part("Ольга Петрова", "attended", { has_paid: true, paid_amount: 1500 });
    const other = part("Тимур Исаев", "attended", { has_paid: true });
    const g = gameWith([under, other]);
    const rows = buildRoster(g, calculateParticipantPayments(g), "all");
    expect(rows.find((r) => r.participant.id === under.id)!.caption).toBe("доплатить 500 сом");
    expect(rows.find((r) => r.participant.id === other.id)!.caption).toBe("оплатил");
  });

  it("shows partial time and the smaller share in the caption", () => {
    const early = part("Ольга Петрова", "attended", { played_minutes: 60 });
    const full = part("Тимур Исаев", "attended");
    const exact = part("Аня Ким", "attended", { played_minutes: 120 });
    const g = gameWith([early, full, exact], { total_cost: 5000 });
    const rows = buildRoster(g, calculateParticipantPayments(g), "all");
    const cap = (id: string) => rows.find((r) => r.participant.id === id)!.caption;
    // 1 ч + 2 ч + 2 ч = 5 ч → 1000 за час.
    expect(cap(early.id)).toBe("1 ч из 2 · должен 1\u00a0000 сом");
    expect(cap(full.id)).toBe("должен 2\u00a0000 сом");
    expect(cap(exact.id)).toBe("должен 2\u00a0000 сом");
  });

  it("says «не пришёл» for those who did not come", () => {
    const g = gameWith([part("Борис Пропал", "absent")]);
    expect(buildRoster(g, calculateParticipantPayments(g), "all")[0].caption).toBe("не пришёл");
  });
});

describe("rosterCounts", () => {
  it("counts here/expected/paid/billable/unpaid/absent", () => {
    expect(rosterCounts(standardGame())).toEqual({
      here: 9,
      expected: 10, // «не пришёл» is not going (isGoing)
      paid: 8,
      billable: 10,
      unpaid: 2,
      absent: 2,
      reserve: 0,
    });
  });
});

describe("equalShare", () => {
  it("returns the share when all billable owe the same", () => {
    const g = gameWith([part("А", "attended"), part("Б", "attended")]);
    expect(equalShare(calculateParticipantPayments(g))).toBe(2000);
  });
  it("returns null when shares differ", () => {
    const g = gameWith([
      part("А", "attended"),
      part("Б", "attended", { played_minutes: 60 }),
    ]);
    expect(equalShare(calculateParticipantPayments(g))).toBeNull();
  });
  it("returns null without total cost", () => {
    const g = gameWith([part("А", "attended")], { total_cost: null });
    expect(equalShare(calculateParticipantPayments(g))).toBeNull();
  });
  it("returns null without billable players", () => {
    const g = gameWith([part("А", "absent")]);
    expect(equalShare(calculateParticipantPayments(g))).toBeNull();
  });
});

describe("nextAttendPatch", () => {
  it("marks confirmed as attended", () => {
    expect(nextAttendPatch(part("А", "confirmed"))).toEqual({
      status: "attended",
      is_billable: true,
    });
  });
  it("reverts attended to confirmed", () => {
    expect(nextAttendPatch(part("А", "attended"))).toEqual({
      status: "confirmed",
      is_billable: defaultBillableForStatus("confirmed"),
    });
  });
  it("marks absent as attended", () => {
    expect(nextAttendPatch(part("А", "absent")).status).toBe("attended");
  });
});

describe("nextPaidPatch", () => {
  it("fills amount and cash when marking paid", () => {
    expect(nextPaidPatch(part("А", "attended"), 400)).toEqual({
      has_paid: true,
      paid_amount: 400,
      payment_method: "cash",
    });
  });
  it("keeps existing amount and method", () => {
    const p = part("А", "attended", {
      paid_amount: 300,
      payment_method: "bank_transfer",
    });
    expect(nextPaidPatch(p, 400)).toEqual({ has_paid: true });
  });
  it("clears amount and method when unmarking", () => {
    const p = part("А", "attended", {
      has_paid: true,
      paid_amount: 400,
      payment_method: "cash",
    });
    expect(nextPaidPatch(p, 400)).toEqual({
      has_paid: false,
      paid_amount: null,
      payment_method: null,
    });
  });
  it("does not set an amount when nothing is owed", () => {
    expect(nextPaidPatch(part("А", "attended"), 0)).toEqual({
      has_paid: true,
      payment_method: "cash",
    });
  });
});

describe("formatMoney", () => {
  it("groups thousands with a non-breaking space and adds the label", () => {
    expect(formatMoney(1200, "KGS")).toBe("1 200 сом");
    expect(formatMoney(400.5, "USD")).toBe("400,5 USD");
  });
});

describe("equalShare without end time", () => {
  it("returns null when every share is zero", () => {
    const g = gameWith([part("А", "attended"), part("Б", "attended")], { end_time: null });
    expect(equalShare(calculateParticipantPayments(g))).toBeNull();
  });
});

describe("moneyState", () => {
  it("is no_cost without total cost", () => {
    const g = gameWith([part("А", "attended")], { total_cost: null });
    expect(moneyState(calculateParticipantPayments(g))).toBe("no_cost");
  });
  it("is no_time when cost is set but the game has no end time", () => {
    const g = gameWith([part("А", "attended")], { end_time: null });
    expect(moneyState(calculateParticipantPayments(g))).toBe("no_time");
  });
  it("is ok with cost and time", () => {
    const g = gameWith([part("А", "attended")]);
    expect(moneyState(calculateParticipantPayments(g))).toBe("ok");
  });
  it("is ok with cost and time but nobody billable yet", () => {
    const g = gameWith([]);
    expect(moneyState(calculateParticipantPayments(g))).toBe("ok");
  });
});

describe("caption order", () => {
  it("puts the debt before the team name so it survives truncation", () => {
    const owing = part("Марина Ли", "attended", { player_id: "pm" });
    const g = gameWith([owing]);
    const [row] = buildRoster(g, calculateParticipantPayments(g), "all");
    expect(row.caption).toBe("должен 4\u00a0000 сом · A");
  });
});

describe("reserve (waitlist)", () => {
  const r1 = part("Ян Резерв", "waitlist", { waitlisted_at: "2026-12-09T10:00:00Z" });
  const r2 = part("Аня Резерв", "waitlist", { waitlisted_at: "2026-12-09T11:00:00Z" });
  const g = gameWith([part("Борис", "confirmed"), r2, part("Отказ", "cancelled"), r1]);

  it("is not going, not billable and not counted as absent", () => {
    const c = rosterCounts(g);
    expect(c.expected).toBe(1);
    expect(c.reserve).toBe(2);
    expect(c.absent).toBe(1);
    expect(c.billable).toBe(1);
    expect(defaultBillableForStatus("waitlist")).toBe(false);
  });

  it("sits after the going players in queue order with its number", () => {
    const rows = buildRoster(g, calculateParticipantPayments(g), "all");
    expect(rows.map((r) => r.participant.player.full_name)).toEqual(["Борис", "Ян Резерв", "Аня Резерв", "Отказ"]);
    expect(rows[1].caption).toBe("в резерве №1");
    expect(rows[2].caption).toBe("в резерве №2");
  });

  it("has its own filter", () => {
    const rows = buildRoster(g, calculateParticipantPayments(g), "reserve");
    expect(rows.map((r) => r.participant.player.full_name)).toEqual(["Ян Резерв", "Аня Резерв"]);
  });
});

describe("debts", () => {
  it("a share marked paid without an amount counts as collected", () => {
    const g = gameWith([
      part("А", "attended", { has_paid: true }),
      part("Б", "attended", { has_paid: true, paid_amount: 2000 }),
    ]);
    expect(calculateParticipantPayments(g).remaining).toBe(0);
  });
  it("invited players owe; non-billable, reserve and declined do not", () => {
    expect(isUnpaidDebt(part("А", "invited"))).toBe(true);
    expect(isUnpaidDebt(part("Б", "confirmed", { is_billable: false }))).toBe(false);
    expect(isUnpaidDebt(part("В", "waitlist"))).toBe(false);
    expect(isUnpaidDebt(part("Г", "absent", { is_billable: true }))).toBe(false);
    expect(isUnpaidDebt(part("Д", "attended", { has_paid: true }))).toBe(false);
  });
});
