import { describe, expect, it } from "vitest";
import { groupDebtsByPlayer } from "./debts";
import type { UnpaidParticipant } from "@/types/domain";

const row = (id: string, player_id: string, game_date: string) =>
  ({ id, player_id, game_id: `g-${game_date}`, player: { id: player_id, full_name: player_id }, game: { id: `g-${game_date}`, game_date, status: "planned", venue: null } }) as unknown as UnpaidParticipant;

describe("groupDebtsByPlayer", () => {
  it("makes one line per player with the sum, newest game first", () => {
    const rows = [row("a", "Данияр", "2026-12-23"), row("b", "Айгерим", "2026-12-23"), row("c", "Данияр", "2026-12-16")];
    const out = groupDebtsByPlayer(rows, { a: 480, b: 480, c: 300.5 });
    expect(out.map((d) => [d.player.id, d.rows.length, d.total, d.unknown])).toEqual([
      ["Данияр", 2, 780.5, false],
      ["Айгерим", 1, 480, false],
    ]);
  });
  it("marks a debt without an amount yet", () => {
    const [d] = groupDebtsByPlayer([row("a", "Данияр", "2026-12-23")], { a: null });
    expect(d.total).toBe(0);
    expect(d.unknown).toBe(true);
  });
});
