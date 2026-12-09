// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { PLAYER_ALL_SKILL_FIELDS, type RatingAccess, type RatingLogSubmission, type SkillScores } from "@/types/domain";

const access = vi.hoisted(() => ({ value: null as RatingAccess | null }));
vi.mock("@/lib/useRatingAccess", () => ({ useRatingAccess: () => access.value }));

const scores = Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, 7])) as SkillScores;
const log: RatingLogSubmission[] = [
  {
    id: "s1",
    rater_id: "p1",
    rater_name: "Алексей",
    created_at: "2026-12-09T15:00:00Z",
    entries: [
      { ...scores, skill_serve: 3, ratee_id: "p2", ratee_name: "Марина", avg: 6.6 },
      { ...scores, ratee_id: "p3", ratee_name: "Тимур", avg: 7 },
    ],
  },
];
const getGameLog = vi.fn(() => Promise.resolve(log));
vi.mock("@/services/ratingLogService", () => ({ ratingLogService: { getGameLog } }));
vi.mock("@/services/gamesService", () => ({ gamesService: { getById: () => Promise.resolve(null) } }));

async function renderPage() {
  const { default: RatingLogPage } = await import("./RatingLogPage");
  render(
    <MemoryRouter initialEntries={["/ratings/g1"]}>
      <Routes>
        <Route path="/ratings/:gameId" element={<RatingLogPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(cleanup);

describe("RatingLogPage", () => {
  it("shows «Нет доступа» and loads nothing without access", async () => {
    access.value = { can_view: false, is_owner: false };
    getGameLog.mockClear();
    await renderPage();
    expect(screen.getByText("Нет доступа")).toBeTruthy();
    expect(getGameLog).not.toHaveBeenCalled();
  });

  it("shows each rater with every rated player's average and 11 scores", async () => {
    access.value = { can_view: true, is_owner: false };
    await renderPage();
    expect(await screen.findByText("Алексей")).toBeTruthy();
    expect(screen.getByText("оценил 2 игроков")).toBeTruthy();
    expect(screen.getByText("6.6")).toBeTruthy();
    expect(screen.getByText("7.0")).toBeTruthy();
    expect(screen.getAllByText("Пода").length).toBe(2);
    expect(screen.getAllByText("7").length).toBe(10 + 11);
    expect(screen.getByText("3")).toBeTruthy();
  });
});
