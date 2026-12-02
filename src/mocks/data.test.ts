import { describe, expect, it } from "vitest";
import { gameParticipantsService, gamesService } from "./gamesService";

describe("mock data store", () => {
  it("persists a participant update so getDetail sees it", async () => {
    const before = await gamesService.getDetail("game-today");
    const unpaid = before!.participants.find((p) => !p.has_paid)!;
    await gameParticipantsService.update(unpaid.id, { has_paid: true });
    const after = await gamesService.getDetail("game-today");
    expect(after!.participants.find((p) => p.id === unpaid.id)!.has_paid).toBe(
      true,
    );
  });

  it("lists only upcoming games, newest first like the real service", async () => {
    const games = await gamesService.list({ range: "upcoming" });
    expect(games.some((g) => g.id === "game-past")).toBe(false);
    const dates = games.map((g) => g.game_date);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it("returns the today game with 12 participants and 2 teams", async () => {
    const g = await gamesService.getDetail("game-today");
    expect(g!.participants).toHaveLength(12);
    expect(g!.participants.every((p) => p.player?.full_name)).toBe(true);
    expect(g!.teams).toHaveLength(2);
  });

  it("lists games with their participants for money summaries", async () => {
    const games = await gamesService.listWithParticipants({ range: "upcoming" });
    const today = games.find((g) => g.id === "game-today")!;
    expect(today.participants).toHaveLength(12);
    expect(today.participants[0].player.full_name).toBeTruthy();
  });
});
