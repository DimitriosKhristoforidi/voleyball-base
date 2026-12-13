import { describe, expect, it } from "vitest";
import { BoardClosedError, boardService } from "./boardService";

describe("mock boardService", () => {
  it("refuses an unknown token", async () => {
    await expect(boardService.get("nope")).rejects.toBeInstanceOf(BoardClosedError);
  });

  it("keeps a past game's link closed, like the database", async () => {
    const { db } = await import("./data");
    const { roundsService } = await import("./roundsService");
    const { todayInBishkek } = await import("@/lib/date");
    const past = db.games.find((g) => g.game_date < todayInBishkek() && g.status !== "cancelled")!;
    const token = await roundsService.issueBoardLink(past.id);
    await expect(boardService.get(token)).rejects.toBeInstanceOf(BoardClosedError);
  });

  it("follows the same rules as the database", async () => {
    const view = await boardService.get("demo-board");
    const [a, b] = view.teams;
    const id = await boardService.start("demo-board", a.id, b.id);
    await boardService.setScore("demo-board", id, 3, 3);
    await expect(boardService.finish("demo-board", id, 3, 3)).rejects.toThrow();
    await boardService.finish("demo-board", id, 25, 20);
    const after = await boardService.get("demo-board");
    expect(after.rounds.find((r) => r.id === id)).toMatchObject({ status: "finished", score_a: 25, score_b: 20 });
    await expect(boardService.cancel("demo-board", id)).rejects.toThrow("round not playing");
  });
});
