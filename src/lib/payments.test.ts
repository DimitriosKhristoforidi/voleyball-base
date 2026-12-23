import { describe, expect, it } from "vitest";
import { dueDebts } from "./payments";

describe("dueDebts", () => {
  it("keeps today and past games, drops future ones", () => {
    const rows = [
      { id: "past", game: { game_date: "2026-12-20" } },
      { id: "today", game: { game_date: "2026-12-23" } },
      { id: "future", game: { game_date: "2027-01-06" } },
    ];
    expect(dueDebts(rows, "2026-12-23").map((r) => r.id)).toEqual(["past", "today"]);
  });
});
