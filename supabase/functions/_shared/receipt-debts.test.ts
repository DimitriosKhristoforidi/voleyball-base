import { describe, expect, it } from "vitest";
import { debtsFromGames } from "./receipt-debts";

const part = (id: string, player_id: string, over: Record<string, unknown> = {}) => ({
  id, player_id, status: "confirmed", is_billable: true, played_minutes: null, paid_amount: null, has_paid: false, ...over,
});

const game = (id: string, game_date: string, over: Record<string, unknown> = {}, parts = [part(`${id}-me`, "me"), part(`${id}-x`, "x")]) => ({
  id, game_date, status: "planned", currency: "сом", total_cost: 960, start_time: "20:00", end_time: "22:00",
  participants_billing: parts, ...over,
});

describe("debtsFromGames", () => {
  it("lists the player's unpaid shares by date, past vs future, with «Оплата по N»", () => {
    const debts = debtsFromGames(
      [game("g2", "2026-12-14"), game("g1", "2026-12-05"), game("g3", "2026-12-11")],
      "me",
      "2026-12-11",
    );
    expect(debts.map((d) => [d.game_id, d.participant_id, d.remaining, d.per_person, d.past, d.currency])).toEqual([
      ["g1", "g1-me", 480, 480, true, "сом"],
      ["g3", "g3-me", 480, 480, true, "сом"],
      ["g2", "g2-me", 480, 480, false, "сом"],
    ]);
  });

  it("skips cancelled games, paid shares and games without a cost", () => {
    const debts = debtsFromGames(
      [
        game("c", "2026-12-01", { status: "cancelled" }),
        game("p", "2026-12-02", {}, [part("p-me", "me", { has_paid: true }), part("p-x", "x")]),
        game("n", "2026-12-03", { total_cost: null }),
        game("f", "2026-12-04", {}, [part("f-me", "me", { paid_amount: 480 }), part("f-x", "x")]),
      ],
      "me",
      "2026-12-11",
    );
    expect(debts).toEqual([]);
  });

  it("per_person is the rounded-up biggest share even when mine is smaller", () => {
    const [d] = debtsFromGames(
      [game("g", "2026-12-05", { total_cost: 1000 }, [part("g-me", "me", { played_minutes: 60 }), part("g-x", "x")])],
      "me",
      "2026-12-11",
    );
    expect(d.remaining).toBe(333.33);
    expect(d.per_person).toBe(667);
  });
});
