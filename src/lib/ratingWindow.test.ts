import { describe, expect, it } from "vitest";
import { ratingWindow } from "./ratingWindow";

describe("ratingWindow", () => {
  const g = (game_date: string, status: "planned" | "completed" | "cancelled" = "completed") => ({ game_date, status });
  it("open from game day to game day + 2", () => {
    expect(ratingWindow(g("2026-12-03"), "2026-12-03")).toBe("open");
    expect(ratingWindow(g("2026-12-01"), "2026-12-03")).toBe("open");
  });
  it("closed after day + 2, not_yet before the game", () => {
    expect(ratingWindow(g("2026-11-30"), "2026-12-03")).toBe("closed");
    expect(ratingWindow(g("2026-12-04"), "2026-12-03")).toBe("not_yet");
  });
  it("crosses month boundaries", () => {
    expect(ratingWindow(g("2026-11-30"), "2026-12-02")).toBe("open");
  });
  it("cancelled games are never open", () => {
    expect(ratingWindow(g("2026-12-03", "cancelled"), "2026-12-03")).toBe("cancelled");
  });
});
