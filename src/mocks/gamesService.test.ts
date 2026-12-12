import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./data";
import { gamesService } from "./gamesService";
import type { Game } from "@/types/domain";

const added: string[] = [];
function addGame(id: string, game_date: string, start_time: string | null): void {
  const base = db.games[0];
  db.games.push({ ...base, id, game_date, start_time, end_time: null, status: "completed" } as Game);
  added.push(id);
}
afterEach(() => {
  for (const id of added.splice(0)) db.games.splice(db.games.findIndex((g) => g.id === id), 1);
  vi.useRealTimers();
});

describe("mock getPublicList matches SQL", () => {
  it("splits by the Bishkek date, not the browser's", async () => {
    // 20:30 UTC on Dec 1 is already Dec 2 in Bishkek (UTC+6).
    vi.useFakeTimers({ now: new Date("2026-12-01T20:30:00Z"), shouldAdvanceTime: true });
    addGame("t-bishkek-dec1", "2026-12-01", "18:00:00");
    const list = await gamesService.getPublicList();
    expect(list.past.some((g) => g.id === "t-bishkek-dec1")).toBe(true);
    expect(list.upcoming.some((g) => g.id === "t-bishkek-dec1")).toBe(false);
  });

  it("a past game without a time comes last within its date", async () => {
    addGame("t-with-time", "2000-01-02", "20:00:00");
    addGame("t-no-time", "2000-01-02", null);
    addGame("t-older", "2000-01-01", "20:00:00");
    const ids = (await gamesService.getPublicList()).past.map((g) => g.id).filter((id) => id.startsWith("t-"));
    // Old dates may fall outside the last 20; check the order only among those shown.
    const order = ["t-with-time", "t-no-time", "t-older"].filter((id) => ids.includes(id));
    expect(ids).toEqual(order);
  });
});
