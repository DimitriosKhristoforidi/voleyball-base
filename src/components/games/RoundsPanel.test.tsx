// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RoundsPanel } from "./RoundsPanel";
import type { GameRound, GameTeamWithMembers, ParticipantWithPlayer } from "@/types/domain";

const { start, finish, remove, setScore } = vi.hoisted(() => ({
  start: vi.fn(async (..._args: unknown[]) => "new-round"),
  finish: vi.fn(async () => {}),
  remove: vi.fn(async () => {}),
  setScore: vi.fn(async () => {}),
}));
vi.mock("@/services/roundsService", () => ({ roundsService: { start, finish, remove, setScore } }));

const team = (id: string, name: string, color: string, sort_order: number, members: string[]) =>
  ({ id, game_id: "g1", name, color, sort_order, members }) as GameTeamWithMembers;
const blue = team("t1", "Синие", "blue", 0, ["p-Аня"]);
const red = team("t2", "Красные", "red", 1, ["p-Бек"]);
const green = team("t3", "Зелёные", "emerald", 2, ["p-Вика"]);

const part = (name: string, status = "attended") =>
  ({ id: `gp-${name}`, player_id: `p-${name}`, status, team_id: null, player: { id: `p-${name}`, full_name: name } }) as unknown as ParticipantWithPlayer;
const people = [part("Аня"), part("Бек"), part("Вика")];

const round = (id: string, minute: number, extra: Partial<GameRound>): GameRound => ({
  id, game_id: "g1", team_a_id: "t1", team_b_id: "t2", score_a: null, score_b: null, status: "playing",
  started_at: `2026-12-12T15:${String(minute).padStart(2, "0")}:00Z`, finished_at: null, updated_at: "2026-12-12T15:00:00Z", players: [], ...extra,
});

function renderPanel(teams: GameTeamWithMembers[], rounds: GameRound[] = [], participants = people) {
  const onChanged = vi.fn(async () => {});
  render(<RoundsPanel gameId="g1" teams={teams} participants={participants} rounds={rounds} onChanged={onChanged} />);
  return onChanged;
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("RoundsPanel", () => {
  it("with two teams starts the round right away", async () => {
    const onChanged = renderPanel([blue, red]);
    fireEvent.click(screen.getByRole("button", { name: "Начать партию" }));
    await waitFor(() => expect(start).toHaveBeenCalledWith("g1", "t1", "t2"));
    expect(onChanged).toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Синие: 0, плюс очко" })).toBeTruthy();
  });

  it("with three teams asks who plays", async () => {
    renderPanel([blue, red, green]);
    fireEvent.click(screen.getByRole("button", { name: "Начать партию" }));
    expect(screen.getByText("Кто играет?")).toBeTruthy();
    const go = screen.getByRole("button", { name: "Начать" }) as HTMLButtonElement;
    fireEvent.click(screen.getByRole("button", { name: "Синие" }));
    expect(go.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Зелёные" }));
    expect(go.disabled).toBe(false);
    fireEvent.click(go);
    await waitFor(() => expect(start).toHaveBeenCalledWith("g1", "t1", "t3"));
  });

  it("needs two teams with players", () => {
    renderPanel([blue, red], [], [part("Аня"), part("Бек", "confirmed")]);
    expect((screen.getByRole("button", { name: "Начать партию" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("warns when the two teams share a player and starts only after a tap", async () => {
    const mixed = team("t2", "Красные", "red", 1, ["p-Бек", "p-Аня"]);
    renderPanel([blue, mixed]);
    fireEvent.click(screen.getByRole("button", { name: "Начать партию" }));
    expect(start).not.toHaveBeenCalled();
    expect(screen.getByText(/Аня в обеих командах/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Начать" }));
    await waitFor(() => expect(start).toHaveBeenCalledWith("g1", "t1", "t2"));
  });

  it("does not warn about a shared player who is not marked «пришёл»", () => {
    const mixed = team("t2", "Красные", "red", 1, ["p-Бек", "p-Гоша"]);
    const withGosha = team("t1", "Синие", "blue", 0, ["p-Аня", "p-Гоша"]);
    renderPanel([withGosha, mixed], [], [part("Аня"), part("Бек"), part("Гоша", "confirmed")]);
    fireEvent.click(screen.getByRole("button", { name: "Начать партию" }));
    expect(start).toHaveBeenCalledWith("g1", "t1", "t2");
  });

  it("shows the playing round instead of the start button", () => {
    renderPanel([blue, red], [round("r1", 0, {})]);
    expect(screen.getByText("Партия 1 · идёт: Синие — Красные")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Начать партию" })).toBeNull();
    expect(screen.getByRole("button", { name: "Табло" })).toBeTruthy();
  });

  it("shows the live score of the playing round and opens the scoreboard", async () => {
    renderPanel([blue, red], [round("r1", 0, { score_a: 18, score_b: 15 })]);
    expect(screen.getByText("18 : 15")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Табло" }));
    expect(await screen.findByRole("button", { name: "Синие: 18, плюс очко" })).toBeTruthy();
  });

  it("lists finished rounds numbered by start time, newest first, with lineups on tap", () => {
    renderPanel([blue, red, green], [
      round("r2", 30, { team_b_id: "t3", score_a: 25, score_b: 21, status: "finished",
        players: [{ player_id: "p-Аня", team_id: "t1", full_name: "Аня" }, { player_id: "p-Вика", team_id: "t3", full_name: "Вика" }] }),
      round("r1", 0, { score_a: 18, score_b: 25, status: "finished" }),
    ]);
    const rows = screen.getAllByRole("button", { name: /^Партия \d/ });
    expect(rows.map((r) => r.getAttribute("aria-label"))).toEqual([
      "Партия 2 · Синие 25 : 21 Зелёные",
      "Партия 1 · Синие 18 : 25 Красные",
    ]);
    expect(screen.queryByText("Вика")).toBeNull();
    fireEvent.click(rows[0]);
    expect(screen.getByText("Вика")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Изменить счёт" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Удалить партию" })).toBeTruthy();
  });

  it("says a round is already playing when the start races", async () => {
    start.mockRejectedValueOnce(new Error('duplicate key value violates unique constraint "game_rounds_one_playing"'));
    const onChanged = renderPanel([blue, red]);
    fireEvent.click(screen.getByRole("button", { name: "Начать партию" }));
    expect(await screen.findByText("Партия уже идёт")).toBeTruthy();
    // The other admin's round shows up without a manual refresh.
    expect(onChanged).toHaveBeenCalled();
  });

  it("explains in Russian when the round was deleted elsewhere while editing its score", async () => {
    finish.mockRejectedValueOnce(new Error("round not found"));
    const onChanged = renderPanel([blue, red], [round("r1", 0, { score_a: 18, score_b: 25, status: "finished" })]);
    fireEvent.click(screen.getByRole("button", { name: /^Партия 1/ }));
    fireEvent.click(screen.getByRole("button", { name: "Изменить счёт" }));
    fireEvent.click(await screen.findByRole("button", { name: "Сохранить" }));
    expect(await screen.findByText("Партию уже удалили или отменили")).toBeTruthy();
    expect(screen.queryByText("round not found")).toBeNull();
    expect(screen.queryByText("Счёт партии")).toBeNull();
    expect(onChanged).toHaveBeenCalled();
  });
});
