import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearLocalScore, createScoreSaver, pruneLocalScores, readLocalScore, type SaveStatus } from "./scoreSaver";

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

let storage: ReturnType<typeof memoryStorage>;
let statuses: SaveStatus[];
beforeEach(() => {
  vi.useFakeTimers();
  storage = memoryStorage();
  statuses = [];
});
afterEach(() => vi.useRealTimers());

function saver(save: (a: number, b: number) => Promise<void>) {
  return createScoreSaver({ roundId: "r1", save, storage, delayMs: 400, retryMs: 3000, onStatus: (s) => statuses.push(s) });
}

describe("createScoreSaver", () => {
  it("sends only the latest score after a pause", async () => {
    const save = vi.fn(async () => {});
    const s = saver(save);
    s.push(1, 0);
    s.push(2, 0);
    s.push(3, 1);
    await vi.advanceTimersByTimeAsync(400);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(3, 1);
    expect(statuses).toContain("saving");
    expect(statuses.at(-1)).toBe("saved");
  });

  it("keeps the score on the device at once, until cleared", async () => {
    const s = saver(vi.fn(async () => {}));
    s.push(4, 2);
    expect(readLocalScore("r1", storage)).toMatchObject({ a: 4, b: 2 });
    await vi.advanceTimersByTimeAsync(400);
    expect(readLocalScore("r1", storage)).toMatchObject({ a: 4, b: 2 });
    clearLocalScore("r1", storage);
    expect(readLocalScore("r1", storage)).toBeNull();
  });

  it("marks the device copy saved once the server has it", async () => {
    const s = saver(vi.fn(async () => {}));
    s.push(4, 2);
    expect(readLocalScore("r1", storage)).toMatchObject({ a: 4, b: 2, synced: false });
    await vi.advanceTimersByTimeAsync(400);
    expect(readLocalScore("r1", storage)).toMatchObject({ a: 4, b: 2, synced: true });
  });

  it("leaves the device copy unsaved while the network is down", async () => {
    const s = saver(vi.fn(async () => {
      throw new Error("net");
    }));
    s.push(4, 2);
    await vi.advanceTimersByTimeAsync(400);
    expect(readLocalScore("r1", storage)).toMatchObject({ synced: false });
  });

  it("goes offline on failure and retries with the newest score", async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error("net")).mockResolvedValue(undefined);
    const s = saver(save);
    s.push(1, 0);
    await vi.advanceTimersByTimeAsync(400);
    expect(statuses.at(-1)).toBe("offline");
    s.push(2, 0);
    await vi.advanceTimersByTimeAsync(3000);
    expect(save).toHaveBeenLastCalledWith(2, 0);
    expect(statuses.at(-1)).toBe("saved");
  });

  it("flush saves now and resolves after the save", async () => {
    const save = vi.fn(async () => {});
    const s = saver(save);
    s.push(5, 5);
    await s.flush();
    expect(save).toHaveBeenCalledWith(5, 5);
  });

  it("dispose stops everything", async () => {
    const save = vi.fn(async () => {});
    const s = saver(save);
    s.push(1, 0);
    s.dispose();
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).not.toHaveBeenCalled();
  });

  it("stops retrying when the server will never take the score", async () => {
    const save = vi.fn(async () => {
      throw new Error("round not playing");
    });
    const s = createScoreSaver({
      roundId: "r1",
      save,
      storage,
      onStatus: (x) => statuses.push(x),
      isFinal: (e) => e instanceof Error && e.message === "round not playing",
    });
    s.push(3, 2);
    await vi.advanceTimersByTimeAsync(400);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(statuses.at(-1)).toBe("stopped");
    expect(readLocalScore("r1", storage)).toMatchObject({ a: 3, b: 2 });
    s.push(4, 2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe("pruneLocalScores", () => {
  it("drops copies older than two days and keeps fresh ones and the free board", () => {
    const now = new Date("2026-12-13T12:00:00Z");
    const m = new Map<string, string>();
    const st = {
      get length() {
        return m.size;
      },
      key: (i: number) => [...m.keys()][i] ?? null,
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    };
    m.set("vb-board-score:old", JSON.stringify({ a: 1, b: 1, at: "2026-12-10T12:00:00Z" }));
    m.set("vb-board-score:fresh", JSON.stringify({ a: 1, b: 1, at: "2026-12-12T12:00:00Z" }));
    m.set("vb-board-score:broken", "{");
    m.set("vb-board-score:free", JSON.stringify({ a: 1, b: 1, at: "2026-01-01T00:00:00Z" }));
    m.set("other", "x");
    pruneLocalScores(st, now);
    expect([...m.keys()].sort()).toEqual(["other", "vb-board-score:free", "vb-board-score:fresh"]);
  });
});
