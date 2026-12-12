import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = vi.hoisted(() => ({ rpc: [] as unknown[][], result: { data: null as unknown, error: null as unknown } }));
vi.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: (...args: unknown[]) => {
      calls.rpc.push(args);
      return Promise.resolve(calls.result);
    },
  },
}));

import { BoardClosedError, boardService } from "./boardService";

beforeEach(() => {
  calls.rpc = [];
  calls.result = { data: null, error: null };
});

describe("boardService", () => {
  it("reads the evening by token", async () => {
    calls.result = { data: { game: { id: "g1" }, teams: [], rounds: [] }, error: null };
    expect((await boardService.get("tok")).game.id).toBe("g1");
    expect(calls.rpc).toEqual([["board_get", { p_token: "tok" }]]);
  });

  it("turns a closed link into BoardClosedError", async () => {
    calls.result = { data: null, error: { message: "board_closed" } };
    await expect(boardService.get("tok")).rejects.toBeInstanceOf(BoardClosedError);
  });

  it("saves the score with the token", async () => {
    await boardService.setScore("tok", "r1", 5, 3);
    expect(calls.rpc).toEqual([["board_set_score", { p_token: "tok", p_round_id: "r1", p_score_a: 5, p_score_b: 3 }]]);
  });
});
