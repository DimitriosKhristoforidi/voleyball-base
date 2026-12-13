// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { renderWithQuery } from "@/test/queryWrapper";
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

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
const getStats = vi.hoisted(() => vi.fn());
vi.mock("@/services/publicStatsService", () => ({
  publicStatsService: { getStats: getStats, getPlayer: () => Promise.resolve(null) },
}));

afterEach(cleanup);
beforeEach(() => getStats.mockImplementation(() => Promise.resolve(stats)));

describe("StatsPage", () => {
  it("shows attendance and total games played in each row", async () => {
    const { default: StatsPage } = await import("./StatsPage");
    renderWithQuery(
      <MemoryRouter>
        <StatsPage />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/9 из 12 игр/)).toBeTruthy();
    expect(screen.getByText(/всего 37/)).toBeTruthy();
  });

  it("the list keeps a readable width on a computer", async () => {
    const { default: StatsPage } = await import("./StatsPage");
    renderWithQuery(
      <MemoryRouter>
        <StatsPage />
      </MemoryRouter>,
    );
    const title = await screen.findByRole("heading", { name: "Статистика" });
    expect(title.closest(".md\\:max-w-3xl")).toBeTruthy();
  });

  it("puts players without a rating last and says so", async () => {
    const { default: StatsPage } = await import("./StatsPage");
    renderWithQuery(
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

  it("opens from cache without a request", async () => {
    const { default: StatsPage } = await import("./StatsPage");
    const first = renderWithQuery(
      <MemoryRouter>
        <StatsPage />
      </MemoryRouter>,
    );
    await screen.findByText("Алексей Ким");
    first.unmount();
    renderWithQuery(
      <MemoryRouter>
        <StatsPage />
      </MemoryRouter>,
      first.client,
    );
    expect(screen.getByText("Алексей Ким")).toBeTruthy();
  });
});
