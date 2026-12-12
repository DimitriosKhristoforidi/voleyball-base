import { describe, expect, it } from "vitest";
import { roundsService } from "./roundsService";
import { db } from "./data";

describe("mock roundsService", () => {
  it("starts a playing round, then finish snapshots the «пришёл» players of both teams", async () => {
    const before = await roundsService.listByGame("game-today");
    const id = await roundsService.start("game-today", "t1", "t2");
    let rounds = await roundsService.listByGame("game-today");
    const r = rounds.find((x) => x.id === id)!;
    expect(rounds).toHaveLength(before.length + 1);
    expect(r.status).toBe("playing");
    expect(r.players).toEqual([]);

    await expect(roundsService.start("game-today", "t1", "t2")).rejects.toThrow();

    await roundsService.finish(id, 25, 21);
    rounds = await roundsService.listByGame("game-today");
    const done = rounds.find((x) => x.id === id)!;
    expect(done.status).toBe("finished");
    expect([done.score_a, done.score_b]).toEqual([25, 21]);
    const here = new Set(
      db.participants.filter((p) => p.game_id === "game-today" && p.status === "attended").map((p) => p.player_id),
    );
    const going = db.teamMembers.filter((m) => (m.team_id === "t1" || m.team_id === "t2") && here.has(m.player_id));
    expect(done.players.map((p) => p.player_id).sort()).toEqual(going.map((m) => m.player_id).sort());
    expect(done.players.every((p) => p.full_name.length > 0)).toBe(true);

    await roundsService.remove(id);
    expect(await roundsService.listByGame("game-today")).toHaveLength(before.length);
  });
});

describe("mockPlayerRounds", () => {
  it("counts the demo rounds and teammates with ≥ 5 rounds together", async () => {
    const { mockPlayerRounds } = await import("./roundsService");
    // p1 plays for t1 in all five demo rounds; t1 won rounds 1, 3, 4.
    const r = mockPlayerRounds("p1");
    expect(r.played).toBeGreaterThanOrEqual(5);
    expect(r.partners.length).toBeGreaterThan(0);
    expect(r.partners.length).toBeLessThanOrEqual(3);
  });
});
