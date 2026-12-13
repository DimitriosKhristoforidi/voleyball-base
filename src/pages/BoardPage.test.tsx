// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { renderWithQuery } from "@/test/queryWrapper";
import type { BoardView } from "@/types/domain";

const svc = vi.hoisted(() => ({
  get: vi.fn(),
  start: vi.fn(async () => "r-new"),
  setScore: vi.fn(async () => {}),
  finish: vi.fn(async () => {}),
  cancel: vi.fn(async () => {}),
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/services/boardService", () => {
  class BoardClosedError extends Error {}
  return { boardService: svc, BoardClosedError };
});

import { BoardClosedError } from "@/services/boardService";
import BoardPage from "./BoardPage";

const view = (rounds: BoardView["rounds"] = []): BoardView => ({
  game: { id: "g1", title: null, game_date: "2026-12-12", start_time: "20:00:00", end_time: "22:00:00", status: "planned" },
  teams: [
    { id: "t1", name: "Синие", color: "blue", sort_order: 0, players: [{ player_id: "p1", full_name: "Аня" }] },
    { id: "t2", name: "Белые", color: "amber", sort_order: 1, players: [{ player_id: "p2", full_name: "Бек" }] },
  ],
  rounds,
});

function open(path: string, before: string[] = []) {
  return renderWithQuery(
    <MemoryRouter initialEntries={[...before, path]} initialIndex={before.length}>
      <Routes>
        <Route path="/g" element={<p>Игры вечера</p>} />
        <Route path="/games" element={<p>Игры</p>} />
        <Route path="/board" element={<BoardPage />} />
        <Route path="/board/:token" element={<BoardPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  Object.values(svc).forEach((f) => f.mockClear());
});
afterEach(cleanup);

describe("BoardPage", () => {
  it("says the board is closed for an expired link", async () => {
    svc.get.mockRejectedValue(new BoardClosedError());
    open("/board/tok");
    expect(await screen.findByText("Табло этой игры уже закрыто")).toBeTruthy();
  });

  it("offers to continue the playing round and hides «Новая партия»", async () => {
    svc.get.mockResolvedValue(view([{
      id: "r1", game_id: "g1", team_a_id: "t1", team_b_id: "t2", score_a: 5, score_b: 3, status: "playing",
      started_at: "2026-12-12T15:00:00Z", finished_at: null, updated_at: "2026-12-12T15:00:00Z",
    }]));
    open("/board/tok");
    expect(await screen.findByRole("button", { name: "Продолжить счёт" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Новая партия" })).toBeNull();
  });

  it("starts a round of the two teams (picked already) and opens the scoreboard", async () => {
    svc.get.mockResolvedValue(view());
    open("/board/tok");
    fireEvent.click(await screen.findByRole("button", { name: "Новая партия" }));
    // Two teams: both are picked already.
    fireEvent.click(await screen.findByRole("button", { name: "Начать" }));
    await waitFor(() => expect(svc.start).toHaveBeenCalledWith("tok", "t1", "t2"));
    expect(await screen.findByRole("button", { name: "Синие: 0, плюс очко" })).toBeTruthy();
  });

  it("without a token is a free scoreboard that saves nothing", async () => {
    open("/board");
    expect(await screen.findByRole("button", { name: "Команда 1: 0, плюс очко" })).toBeTruthy();
    expect(svc.get).not.toHaveBeenCalled();
  });

  it("free board: closing without history goes to the players' app, not sign-in", async () => {
    open("/board");
    fireEvent.click(screen.getByRole("button", { name: "Закрыть" }));
    expect(await screen.findByText("Игры вечера")).toBeTruthy();
  });

  it("free board: closing goes back where it came from", async () => {
    open("/board", ["/games"]);
    fireEvent.click(screen.getByRole("button", { name: "Закрыть" }));
    expect(await screen.findByText("Игры")).toBeTruthy();
  });
});
