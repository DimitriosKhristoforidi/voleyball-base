// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { PLAYER_ALL_SKILL_FIELDS, type RatingSession, type SkillScores } from "@/types/domain";

const skills = Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, 5])) as SkillScores;
const session: RatingSession = {
  game: { id: "g1", game_date: "2026-12-09", start_time: "20:00", end_time: "22:00", status: "completed", venue_name: null },
  window: "open",
  players: [
    { id: "a", full_name: "Алексей Ким", already_rated: true, has_skills: false, skills },
    { id: "b", full_name: "Марина Ли", already_rated: false, has_skills: false, skills },
  ],
};

vi.mock("@/services/ratingsService", () => ({
  ratingsService: { getSession: () => Promise.resolve(session), submit: () => Promise.resolve() },
}));

const renderPage = async () => {
  const { default: RateGamePage } = await import("./RateGamePage");
  render(
    <MemoryRouter initialEntries={["/games/g1/rate"]}>
      <Routes>
        <Route path="/games/:id/rate" element={<RateGamePage />} />
      </Routes>
    </MemoryRouter>,
  );
};

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("RateGamePage: remembered device", () => {
  it("a remembered player who already rated sees «Ты уже оценил», «Это не я» opens the full list", async () => {
    localStorage.setItem("vb-me", JSON.stringify({ playerId: "a", secret: "mock-a" }));
    await renderPage();
    expect(await screen.findByText("Ты уже оценил эту игру")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Это не я" }));
    expect(await screen.findByText("Марина Ли")).toBeTruthy();
    expect(localStorage.getItem("vb-me")).toBeNull();
  });

  it("a remembered player who has not rated sees only their own name", async () => {
    localStorage.setItem("vb-me", JSON.stringify({ playerId: "b", secret: "mock-b" }));
    await renderPage();
    expect(await screen.findByText("Марина Ли")).toBeTruthy();
    expect(screen.queryByText("Алексей Ким")).toBeNull();
  });
});
