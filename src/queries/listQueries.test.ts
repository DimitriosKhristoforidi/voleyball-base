import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
import { makeTestQueryClient } from "@/test/queryWrapper";
import { afterMerge, dropGameFromCache, patchPlayerInGames } from "./listQueries";

describe("afterMerge", () => {
  it("drops the duplicate and marks players and games stale", async () => {
    const client = makeTestQueryClient();
    client.setQueryData(["players", "all"], []);
    client.setQueryData(["player", "dup"], { id: "dup" });
    client.setQueryData(["game", "g1"], { id: "g1" });
    client.setQueryData(["games", "upcoming"], []);
    await afterMerge(client, "dup");
    expect(client.getQueryData(["player", "dup"])).toBeUndefined();
    expect(client.getQueryState(["players", "all"])?.isInvalidated).toBe(true);
    expect(client.getQueryState(["game", "g1"])?.isInvalidated).toBe(true);
    expect(client.getQueryState(["games", "upcoming"])?.isInvalidated).toBe(true);
  });
});

describe("dropGameFromCache", () => {
  it("takes a deleted game out of the lists and the home screen at once", () => {
    const client = makeTestQueryClient();
    client.setQueryData(["game", "g1"], { id: "g1" });
    client.setQueryData(["games", "upcoming"], [{ id: "g1" }, { id: "g2" }]);
    client.setQueryData(["games", "past"], [{ id: "g3" }]);
    client.setQueryData(["dashboard"], {
      upcoming: [{ id: "g1" }, { id: "g2" }],
      next: { id: "g1" },
      unpaid: [{ id: "u1", game_id: "g1" }, { id: "u2", game_id: "g2" }],
      newcomers: 0,
      receipts: 0,
    });
    dropGameFromCache(client, "g1");
    expect(client.getQueryData(["game", "g1"])).toBeUndefined();
    expect(client.getQueryData(["games", "upcoming"])).toEqual([{ id: "g2" }]);
    expect(client.getQueryData(["games", "past"])).toEqual([{ id: "g3" }]);
    const dash = client.getQueryData<{ upcoming: { id: string }[]; next: unknown; unpaid: { id: string }[] }>(["dashboard"])!;
    expect(dash.upcoming).toEqual([{ id: "g2" }]);
    expect(dash.next).toBeNull();
    expect(dash.unpaid.map((u) => u.id)).toEqual(["u2"]);
    expect(client.getQueryState(["games", "upcoming"])?.isInvalidated).toBe(true);
  });
});

describe("patchPlayerInGames", () => {
  it("shows a renamed player in cached games and game lists at once", () => {
    const client = makeTestQueryClient();
    const old = { id: "p1", full_name: "Аня" };
    client.setQueryData(["game", "g1"], { id: "g1", participants: [{ id: "x", player_id: "p1", player: old }, { id: "y", player_id: "p2", player: { id: "p2", full_name: "Боря" } }] });
    client.setQueryData(["games", "past"], [{ id: "g1", participants: [{ id: "x", player_id: "p1", player: old }] }]);
    patchPlayerInGames(client, { id: "p1", full_name: "Анна" } as never);
    const g = client.getQueryData<{ participants: { player: { full_name: string } }[] }>(["game", "g1"])!;
    expect(g.participants.map((p) => p.player.full_name)).toEqual(["Анна", "Боря"]);
    const list = client.getQueryData<{ participants: { player: { full_name: string } }[] }[]>(["games", "past"])!;
    expect(list[0].participants[0].player.full_name).toBe("Анна");
    expect(client.getQueryState(["game", "g1"])?.isInvalidated).toBe(true);
  });
});
