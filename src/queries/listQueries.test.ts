import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
import { makeTestQueryClient } from "@/test/queryWrapper";
import { afterMerge } from "./listQueries";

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
