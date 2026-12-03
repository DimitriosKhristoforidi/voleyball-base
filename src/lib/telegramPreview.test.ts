import { describe, expect, it } from "vitest";
import { buildRatingPreview } from "./telegramPreview";
import { getRateGameUrl, getStatsUrl } from "./publicGameUrl";

describe("rating invite", () => {
  it("links to the rate page and stats", () => {
    expect(getRateGameUrl("g1")).toMatch(/\/games\/g1\/rate$/);
    expect(getStatsUrl()).toMatch(/\/stats$/);
  });

  it("preview mentions the game day and the rate link", () => {
    const text = buildRatingPreview({ id: "g1", game_date: "2026-12-03", title: null });
    expect(text).toContain("3 декабря");
    expect(text).toContain("/games/g1/rate");
    expect(text).toContain("/stats");
    expect(text).toContain("2 дня");
  });
});
