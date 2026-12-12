// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { TeamsBoard } from "./TeamsBoard";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));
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
  it("shows only players who are going: no cancelled, absent or waitlist", () => {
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
    expect(screen.getByText("Идёт")).toBeTruthy();
    expect(screen.getByText("Пришёл")).toBeTruthy();
    for (const name of ["Отказался", "Отказался в команде", "Не пришёл", "Резерв"]) {
      expect(screen.queryByText(name)).toBeNull();
    }
    const bench = screen.getByText("На скамейке").parentElement!;
    expect(within(bench).getByText("1")).toBeTruthy();
  });
});
