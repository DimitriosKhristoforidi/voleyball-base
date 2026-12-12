import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ from: [] as string[], select: [] as string[], result: null as unknown }));

vi.mock("@/lib/supabase", () => {
  const chain = {
    select(s: string) { calls.select.push(s); return chain; },
    eq() { return chain; },
    order() { return chain; },
    maybeSingle() { return Promise.resolve({ data: calls.result, error: null }); },
    then(resolve: (v: unknown) => void) { resolve({ data: [], error: null }); },
  };
  return { supabase: { from(t: string) { calls.from.push(t); return chain; } } };
});

import { gamesService } from "./gamesService";

beforeEach(() => {
  calls.from = [];
  calls.select = [];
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
            { player_id: "pl2", created_at: "2026-01-02T00:00:00Z" },
            { player_id: "pl1", created_at: "2026-01-01T00:00:00Z" },
          ],
        },
        { id: "t1b", sort_order: 0, created_at: "2026-01-02T00:00:00Z" },
        { id: "t1a", sort_order: 0, created_at: "2026-01-01T00:00:00Z" },
      ],
    };
    const d = await gamesService.getDetail("g1");
    expect(calls.from).toEqual(["games"]);
    expect(calls.select[0]).toContain("participants:game_participants(*, player:players(*))");
    expect(calls.select[0]).toContain("teams:game_teams(*, members:game_team_members(player_id, created_at))");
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
