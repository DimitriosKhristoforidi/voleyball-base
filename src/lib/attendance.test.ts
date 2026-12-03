import { describe, expect, it } from "vitest";
import { attendanceStats } from "./attendance";

const TODAY = "2026-12-03";

describe("attendanceStats", () => {
  const games = [
    { id: "g1", game_date: "2026-12-02", status: "completed" as const },
    { id: "g2", game_date: "2026-11-30", status: "completed" as const },
    { id: "g3", game_date: "2026-12-03", status: "cancelled" as const },
    { id: "g4", game_date: "2026-12-10", status: "planned" as const },
    { id: "g5", game_date: "2026-08-25", status: "completed" as const },
  ];
  it("counts non-cancelled past games within 90 days", () => {
    const s = attendanceStats(games, new Set(["g1", "g5"]), TODAY);
    expect(s.attended_90).toBe(1);
    expect(s.games_90).toBe(2);
    expect(s.games_total).toBe(2);
  });
  it("recent: newest first, max 12, no future or cancelled", () => {
    const many = Array.from({ length: 15 }, (_, i) => ({
      id: `m${i}`,
      game_date: `2026-11-${String(i + 1).padStart(2, "0")}`,
      status: "completed" as const,
    }));
    const s = attendanceStats([...many, ...games], new Set(["g1"]), TODAY);
    expect(s.recent).toHaveLength(12);
    expect(s.recent[0]).toEqual({ game_date: "2026-12-02", attended: true });
    expect(s.recent.some((r) => r.game_date === "2026-12-10" || r.game_date === "2026-12-03")).toBe(false);
  });
});
