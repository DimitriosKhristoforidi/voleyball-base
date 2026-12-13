import { describe, expect, it } from "vitest";
import { gameParticipantsService, gamesService } from "./gamesService";
import { RatingError, ratingsService } from "./ratingsService";
import { publicStatsService } from "./publicStatsService";
import { playersService } from "./playersService";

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

describe("mock ratings and public stats", () => {
  it("game-today is open; a rater can submit once", async () => {
    const s = await ratingsService.getSession("game-today");
    expect(s!.window).toBe("open");
    const rater = s!.players.find((p) => !p.already_rated)!;
    const other = s!.players.find((p) => p.id !== rater.id)!;
    await ratingsService.submit("game-today", `mock-${rater.id}`, [{ ratee_id: other.id, ...other.skills }]);
    const after = await ratingsService.getSession("game-today");
    expect(after!.players.find((p) => p.id === rater.id)!.already_rated).toBe(true);
    await expect(ratingsService.submit("game-today", `mock-${rater.id}`, [])).rejects.toMatchObject({
      code: "already_rated",
    });
    await expect(ratingsService.submit("game-today", `mock-${rater.id}`, [])).rejects.toBeInstanceOf(RatingError);
  });

  it("a bad secret is invalid_identity", async () => {
    await expect(ratingsService.submit("game-today", "nope", [])).rejects.toMatchObject({ code: "invalid_identity" });
  });

  it("a closed game rejects ratings", async () => {
    const s = await ratingsService.getSession("game-rated-closed");
    expect(s!.window).toBe("closed");
    await expect(ratingsService.submit("game-rated-closed", "mock-p1", [])).rejects.toMatchObject({
      code: "rating_closed",
    });
  });

  it("public stats hide private fields; someone has peer skills", async () => {
    const stats = await publicStatsService.getStats();
    const json = JSON.stringify(stats);
    expect(json).not.toMatch(/phone|notes|telegram|paid/);
    expect(stats.players.some((p) => p.source === "peers")).toBe(true);
    const unrated = stats.players.filter((p) => p.source === "none");
    expect(unrated.length).toBeGreaterThan(0);
    expect(unrated.every((p) => p.rating == null && p.skills.skill_serve == null)).toBe(true);
    const rated = stats.players.find((p) => p.source === "peers")!;
    expect(rated.rating!).toBeGreaterThan(5);
    expect(rated.rating!).toBeLessThanOrEqual(10);
    expect(stats.players.every((p) => p.games_90 >= p.attended_90)).toBe(true);
  });

  it("public player has recent games and group average", async () => {
    const p = await publicStatsService.getPlayer("p1");
    expect(p!.recent.length).toBeGreaterThan(0);
    expect(p!.group_avg.skill_serve).not.toBeNull();
    expect(await publicStatsService.getPlayer("nope")).toBeNull();
  });

  it("admin effective skills match public stats", async () => {
    const rows = await playersService.listEffectiveSkills();
    const stats = await publicStatsService.getStats();
    const peer = stats.players.find((p) => p.source === "peers")!;
    expect(rows.find((r) => r.player_id === peer.id)!.skills).toEqual(peer.skills);
  });
});
