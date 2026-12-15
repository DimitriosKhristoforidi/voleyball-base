// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { renderWithQuery } from "@/test/queryWrapper";
import PlayerDetailPage from "./PlayerDetailPage";
import { PLAYER_ALL_SKILL_FIELDS, type PublicPlayer, type SkillValues } from "@/types/domain";

const rated = Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, 7])) as SkillValues;
const stats: PublicPlayer = {
  id: "p1", full_name: "Азим", positions: [], skills: rated, rating: 7, peer_count: 9, source: "peers",
  attended_90: 4, games_90: 5, games_total: 12,
  recent: [],
  history: [{ month: "2026-11", rating: 6.5, count: 3 }, { month: "2026-12", rating: 7, count: 6 }],
  group_avg: rated,
  rounds: { played: 5, won: 3, partners: [{ player_id: "p2", full_name: "Марина", played: 5, won: 3 }] },
};

const getPlayer = vi.hoisted(() => vi.fn());

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/services/playersService", () => ({
  playersService: {
    getById: () =>
      Promise.resolve({
        id: "p1", full_name: "Азим", is_active: true, pending_review: false,
        positions: [], notes: null, phone: null, telegram_username: null,
      }),
    listEffectiveSkills: () => Promise.resolve([]),
  },
}));
vi.mock("@/services/publicStatsService", () => ({ publicStatsService: { getPlayer } }));

function show() {
  return renderWithQuery(
    <MemoryRouter initialEntries={["/players/p1"]}>
      <Routes>
        <Route path="/players/:id" element={<PlayerDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

// The growth chart measures its width; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);

describe("PlayerDetailPage", () => {
  it("shows the players' stats inside the admin card, without links to public pages", async () => {
    getPlayer.mockResolvedValueOnce(stats);
    show();
    await screen.findByTestId("player-stats");
    expect(screen.getByText("4 из 5")).toBeTruthy();
    expect(screen.getByText("60%")).toBeTruthy();
    expect(screen.getByText("Чаще выигрывает с: Марина")).toBeTruthy();
    expect(screen.getByText("Рост")).toBeTruthy();
    expect(screen.getByText("среднее по группе")).toBeTruthy();
    for (const link of screen.queryAllByRole("link")) {
      expect(link.getAttribute("href") ?? "").not.toMatch(/^\/stats/);
    }
  });

  it("a player missing from public stats keeps the admin skills block", async () => {
    getPlayer.mockResolvedValueOnce(null);
    show();
    await screen.findByText("Пока мало оценок");
    expect(screen.queryByTestId("player-stats")).toBeNull();
  });
});
