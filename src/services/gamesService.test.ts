import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ from: [] as string[], select: [] as string[], result: null as unknown, rpc: [] as unknown[][] }));

vi.mock("@/lib/supabase", () => {
  const chain = {
    select(s: string) { calls.select.push(s); return chain; },
    eq() { return chain; },
    order() { return chain; },
    maybeSingle() { return Promise.resolve({ data: calls.result, error: null }); },
    then(resolve: (v: unknown) => void) { resolve({ data: [], error: null }); },
  };
  return {
    supabase: {
      from(t: string) { calls.from.push(t); return chain; },
      rpc(...args: unknown[]) { calls.rpc.push(args); return Promise.resolve({ data: [{ id: "new" }], error: null }); },
    },
  };
});

import { gamesService, parsePublicGamesList, teamsService } from "./gamesService";

beforeEach(() => {
  calls.from = [];
  calls.select = [];
  calls.rpc = [];
});

describe("gamesService.getDetail", () => {
  it("getDetail makes one request", async () => {
    calls.result = {
      id: "g1",
      venue: null,
      participants: [
        { id: "p2", created_at: "2026-01-02T00:00:00Z" },
        { id: "p1", created_at: "2026-01-01T00:00:00Z" },
      ],
      teams: [
        {
          id: "t2",
          sort_order: 1,
          created_at: "2026-01-01T00:00:00Z",
          members: [
            { player_id: "pl2", position: 7 },
            { player_id: "pl1", position: 3 },
          ],
        },
        { id: "t1b", sort_order: 0, created_at: "2026-01-02T00:00:00Z" },
        { id: "t1a", sort_order: 0, created_at: "2026-01-01T00:00:00Z" },
      ],
    };
    const d = await gamesService.getDetail("g1");
    expect(calls.from).toEqual(["games"]);
    expect(calls.select[0]).toContain("participants:game_participants(*, player:players(*))");
    expect(calls.select[0]).toContain("teams:game_teams(*, members:game_team_members(player_id, position))");
    expect(d?.participants.map((p) => p.id)).toEqual(["p1", "p2"]);
    expect(d?.teams.map((t) => t.id)).toEqual(["t1a", "t1b", "t2"]);
    // Members become player ids in the order they were added; none → [].
    expect(d?.teams[2].members).toEqual(["pl1", "pl2"]);
    expect(d?.teams[0].members).toEqual([]);
  });

  it("returns null for a missing game", async () => {
    calls.result = null;
    expect(await gamesService.getDetail("nope")).toBeNull();
  });
});

describe("teamsService.createMany", () => {
  it("creates teams and members in one call (all or nothing)", async () => {
    const teams = [{ name: "A", color: "blue", sort_order: 2, member_ids: ["p2", "p1"] }];
    expect(await teamsService.createMany("g1", teams)).toEqual([{ id: "new" }]);
    expect(calls.rpc).toEqual([["create_teams", { p_game_id: "g1", p_teams: teams }]]);
    expect(calls.from).toEqual([]);
  });
});

describe("parsePublicGamesList", () => {
  it("turns numbers in strings into numbers and keeps a missing round as null", () => {
    const list = parsePublicGamesList({
      upcoming: [
        {
          id: "g1", title: null, game_date: "2026-12-12", start_time: null, end_time: null, status: "planned",
          venue_name: "СК", going: "4", max_players: "14",
          playing: { team_a: "Синие", team_b: "Белые", score_a: "18", score_b: 15 },
        },
      ],
      past: [
        { id: "g0", title: "Т", game_date: "2026-12-10", start_time: "20:00:00", end_time: null, status: "completed",
          venue_name: null, going: 10, max_players: null, playing: null },
      ],
    });
    expect(list.upcoming[0]).toMatchObject({ going: 4, max_players: 14, start_time: null,
      playing: { team_a: "Синие", team_b: "Белые", score_a: 18, score_b: 15 } });
    expect(list.past[0]).toMatchObject({ playing: null, max_players: null, venue_name: null });
  });

  it("garbage gives empty lists", () => {
    expect(parsePublicGamesList(null)).toEqual({ upcoming: [], past: [] });
    expect(parsePublicGamesList({ upcoming: "x" })).toEqual({ upcoming: [], past: [] });
  });
});
