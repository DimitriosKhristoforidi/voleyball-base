import { describe, expect, it } from "vitest";
import { gameEndAt, gameHasEnded } from "./game-time";

describe("gameEndAt", () => {
  it("start + duration in Bishkek time (UTC+6)", () => {
    expect(gameEndAt("2026-12-12", "19:00:00", "21:00:00").toISOString()).toBe("2026-12-12T15:00:00.000Z");
    expect(gameEndAt("2026-12-12", "19:00", null).toISOString()).toBe("2026-12-12T15:00:00.000Z");
    expect(gameEndAt("2026-12-12", "23:00", "01:00").toISOString()).toBe("2026-12-12T19:00:00.000Z");
  });

  it("no start time: end of the game day", () => {
    expect(gameEndAt("2026-12-12", null, null).toISOString()).toBe("2026-12-12T18:00:00.000Z");
  });

  it("gameHasEnded compares with now", () => {
    const g = { game_date: "2026-12-12", start_time: "19:00", end_time: "21:00" };
    expect(gameHasEnded(g, new Date("2026-12-12T14:59:00Z"))).toBe(false);
    expect(gameHasEnded(g, new Date("2026-12-12T15:00:00Z"))).toBe(true);
  });
});
