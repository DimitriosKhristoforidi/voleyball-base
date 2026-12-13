// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TeamsBoard } from "./TeamsBoard";
import type { GameTeamWithMembers, ParticipantWithPlayer } from "@/types/domain";

const svc = vi.hoisted(() => ({ createMany: vi.fn(), remove: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/services/gamesService", () => ({ teamsService: svc }));

beforeEach(() => {
  svc.createMany.mockReset().mockResolvedValue([]);
  svc.remove.mockReset().mockRejectedValue(
    new Error('update or delete on table "game_teams" violates foreign key constraint "game_rounds_team_a_id_fkey"'),
  );
});
afterEach(cleanup);

function part(name: string, status = "attended"): ParticipantWithPlayer {
  return {
    id: `gp-${name}`,
    player_id: name,
    status,
    player: { id: name, full_name: name },
  } as unknown as ParticipantWithPlayer;
}
function team(id: string, name: string, members: string[]): GameTeamWithMembers {
  return { id, game_id: "g1", name, color: "blue", sort_order: 0, members } as unknown as GameTeamWithMembers;
}

function renderBoard(opts: {
  participants: ParticipantWithPlayer[];
  teams?: GameTeamWithMembers[];
  onToggleMember?: (teamId: string, playerId: string, on: boolean) => Promise<void>;
}) {
  const onChanged = vi.fn(async () => {});
  render(
    <TeamsBoard
      gameId="g1"
      teams={opts.teams ?? []}
      participants={opts.participants}
      playedTeamIds={new Set()}
      onToggleMember={opts.onToggleMember ?? (async () => {})}
      onChanged={onChanged}
    />,
  );
  return { onChanged };
}

describe("TeamsBoard", () => {
  it("splits into new teams of the players marked «пришёл»", async () => {
    const { onChanged } = renderBoard({
      participants: [part("А"), part("Б"), part("В"), part("Г"), part("Идёт", "confirmed")],
    });
    fireEvent.click(screen.getByRole("button", { name: /Разбить/ }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/2 команды из 4 игроков/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Разбить" }));
    await waitFor(() => expect(svc.createMany).toHaveBeenCalledTimes(1));
    const [gameId, teams] = svc.createMany.mock.calls[0] as [string, { member_ids: string[] }[]];
    expect(gameId).toBe("g1");
    expect(teams.map((t) => t.member_ids.length)).toEqual([2, 2]);
    expect(teams.flatMap((t) => t.member_ids)).not.toContain("Идёт");
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it("refreshes the board even when creating teams fails", async () => {
    svc.createMany.mockRejectedValueOnce(new Error("Сеть недоступна"));
    const { onChanged } = renderBoard({ participants: [part("А"), part("Б"), part("В"), part("Г")] });
    fireEvent.click(screen.getByRole("button", { name: /Разбить/ }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Разбить" }));
    expect(await screen.findByText("Сеть недоступна")).toBeTruthy();
    expect(onChanged).toHaveBeenCalled();
  });

  it("keeps its actions in the bottom bar: «Составы в чат», «Разбить», «Новая команда»", async () => {
    renderBoard({ participants: [part("А")] });
    // No teams yet and no sender: nothing to send.
    expect(screen.getByRole("button", { name: "Составы в чат" }).hasAttribute("disabled")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Новая команда" }));
    await waitFor(() => expect(svc.createMany).toHaveBeenCalledTimes(1));
    const [, teams] = svc.createMany.mock.calls[0] as [string, { member_ids: string[] }[]];
    expect(teams).toHaveLength(1);
    expect(teams[0].member_ids).toEqual([]);
  });

  it("can't split fewer than four players and says why", () => {
    renderBoard({ participants: [part("А"), part("Б"), part("В")] });
    expect(screen.getByRole("button", { name: /Разбить/ }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByText(/Для «Разбить» нужно минимум 4 отмеченных «пришёл»/)).toBeTruthy();
  });

  it("picks team players from those marked «пришёл»; one player may be in two teams", async () => {
    const onToggleMember = vi.fn(async () => {});
    renderBoard({
      participants: [part("Аня"), part("Бек"), part("Идёт", "confirmed")],
      teams: [team("t1", "Синие", ["Аня"]), team("t2", "Красные", ["Аня"])],
      onToggleMember,
    });
    expect(screen.getAllByText("Аня")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Игроки команды Синие" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByText("Идёт")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Бек" }));
    expect(onToggleMember).toHaveBeenCalledWith("t1", "Бек", true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Аня" }));
    expect(onToggleMember).toHaveBeenCalledWith("t1", "Аня", false);
  });

  it("dims a member no longer marked «пришёл» and leaves them out of the count", () => {
    renderBoard({
      participants: [part("Аня"), part("Бек", "confirmed")],
      teams: [team("t1", "Синие", ["Аня", "Бек"])],
    });
    expect(screen.getByText("не отмечен")).toBeTruthy();
    const card = screen.getByText("Синие").closest("section")!;
    expect(within(card).getByText("1")).toBeTruthy();
  });

  it("lets the admin take out a member no longer marked «пришёл»; copy leaves them out", async () => {
    const onToggleMember = vi.fn(async () => {});
    renderBoard({
      participants: [part("Аня"), part("Бек", "confirmed")],
      teams: [team("t1", "Синие", ["Аня", "Бек"])],
      onToggleMember,
    });
    fireEvent.click(screen.getByRole("button", { name: "Копировать Синие" }));
    await waitFor(() => expect(svc.createMany).toHaveBeenCalled());
    const [, copied] = svc.createMany.mock.calls[0] as [string, { member_ids: string[] }[]];
    expect(copied[0].member_ids).toEqual(["Аня"]);
    fireEvent.click(screen.getByRole("button", { name: "Игроки команды Синие" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /Бек/ }));
    expect(onToggleMember).toHaveBeenCalledWith("t1", "Бек", false);
  });

  it("explains why a team that played can't be removed", async () => {
    renderBoard({ participants: [part("Аня")], teams: [team("t1", "Синие", ["Аня"])] });
    fireEvent.click(screen.getByRole("button", { name: "Удалить Синие" }));
    fireEvent.click(await screen.findByRole("button", { name: "Удалить" }));
    expect(await screen.findByText("Команда уже играла в партиях")).toBeTruthy();
  });
});
