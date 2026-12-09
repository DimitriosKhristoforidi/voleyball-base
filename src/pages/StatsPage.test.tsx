// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { PLAYER_ALL_SKILL_FIELDS, type PublicStats, type SkillValues } from "@/types/domain";

const skills = Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, 4])) as SkillValues;
const stats: PublicStats = {
  players: [
    {
      id: "p1",
      full_name: "Алексей Ким",
      positions: [],
      skills,
      rating: 4,
      peer_count: 3,
      source: "peers",
      attended_90: 9,
      games_90: 12,
      games_total: 37,
    },
    {
      id: "p0",
      full_name: "Аня Новенькая",
      positions: [],
      skills: Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, null])) as SkillValues,
      rating: null,
      peer_count: 1,
      source: "none",
      attended_90: 12,
      games_90: 12,
      games_total: 12,
    },
  ],
  group_avg: skills,
};

vi.mock("@/services/publicStatsService", () => ({
  publicStatsService: { getStats: () => Promise.resolve(stats), getPlayer: () => Promise.resolve(null) },
}));

afterEach(cleanup);

describe("StatsPage", () => {
  it("shows attendance and total games played in each row", async () => {
    const { default: StatsPage } = await import("./StatsPage");
    render(
      <MemoryRouter>
        <StatsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/9\/12/)).toBeTruthy();
    expect(screen.getByText(/37 всего/)).toBeTruthy();
  });

  it("puts players without a rating last and says so", async () => {
    const { default: StatsPage } = await import("./StatsPage");
    render(
      <MemoryRouter>
        <StatsPage />
      </MemoryRouter>,
    );
    await screen.findByText("Алексей Ким");
    const names = screen.getAllByRole("link").map((a) => a.textContent ?? "");
    const iRated = names.findIndex((t) => t.includes("Алексей Ким"));
    const iNew = names.findIndex((t) => t.includes("Аня Новенькая"));
    expect(iRated).toBeGreaterThanOrEqual(0);
    expect(iNew).toBeGreaterThan(iRated);
    expect(names[iNew]).toContain("мало оценок");
  });
});
