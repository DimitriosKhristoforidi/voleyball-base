// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { TeamsBoard } from "./TeamsBoard";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/services/gamesService", () => ({
  gameParticipantsService: {},
  teamsService: {
    remove: async () => {
      throw new Error('update or delete on table "game_teams" violates foreign key constraint "game_rounds_team_a_id_fkey"');
    },
  },
}));
afterEach(cleanup);
import type { GameTeam, ParticipantWithPlayer } from "@/types/domain";

function part(name: string, status: string, team_id: string | null = null): ParticipantWithPlayer {
  return {
    id: `gp-${name}`,
    player_id: `p-${name}`,
    status,
    team_id,
    player: { id: `p-${name}`, full_name: name },
  } as unknown as ParticipantWithPlayer;
}

const teams = [
  { id: "t1", game_id: "g1", name: "Команда 1", color: "blue", sort_order: 0 },
  { id: "t2", game_id: "g1", name: "Команда 2", color: "red", sort_order: 1 },
] as unknown as GameTeam[];

describe("TeamsBoard", () => {
  it("shows only players marked «пришёл»", () => {
    render(
      <TeamsBoard
        gameId="g1"
        teams={teams}
        participants={[
          part("Идёт", "confirmed"),
          part("Пришёл", "attended", "t1"),
          part("Отказался", "cancelled"),
          part("Отказался в команде", "cancelled", "t2"),
          part("Не пришёл", "absent"),
          part("Резерв", "waitlist"),
        ]}
        onChanged={async () => {}}
      />,
    );
    expect(screen.getByText("Пришёл")).toBeTruthy();
    for (const name of ["Идёт", "Отказался", "Отказался в команде", "Не пришёл", "Резерв"]) {
      expect(screen.queryByText(name)).toBeNull();
    }
    const bench = screen.getByText("На скамейке").parentElement!;
    expect(within(bench).getByText("0")).toBeTruthy();
  });

  it("explains why a team that played can't be removed", async () => {
    render(<TeamsBoard gameId="g1" teams={teams} participants={[part("Пришёл", "attended", "t1")]} onChanged={async () => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Убрать Команда 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Убрать" }));
    expect(await screen.findByText("Команда уже играла в партиях")).toBeTruthy();
  });

  it("asks to mark who came when nobody is marked yet", () => {
    render(<TeamsBoard gameId="g1" teams={teams} participants={[part("Идёт", "confirmed")]} onChanged={async () => {}} />);
    expect(screen.getByText("Отметьте на вкладке «Игроки», кто пришёл")).toBeTruthy();
  });
});
