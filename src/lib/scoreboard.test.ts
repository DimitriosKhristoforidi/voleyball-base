import { describe, expect, it } from "vitest";
import {
  boardGoneText,
  boardReducer,
  classifyGesture,
  initBoard,
  pickStartScore,
  type BoardAction,
  type BoardState,
} from "./scoreboard";

const run = (s: BoardState, ...actions: BoardAction[]) => actions.reduce(boardReducer, s);
const plus = (side: "a" | "b"): BoardAction => ({ type: "point", side, delta: 1 });
const minus = (side: "a" | "b"): BoardAction => ({ type: "point", side, delta: -1 });

describe("boardReducer", () => {
  it("adds points and remembers each step", () => {
    const s = run(initBoard(0, 0), plus("a"), plus("a"), plus("a"));
    expect([s.a, s.b]).toEqual([3, 0]);
    expect(s.history).toHaveLength(3);
  });

  it("never goes below 0 or above 99, and such taps leave no history", () => {
    const low = run(initBoard(0, 0), minus("b"));
    expect(low.b).toBe(0);
    expect(low.history).toHaveLength(0);
    const high = run(initBoard(99, 0), plus("a"));
    expect(high.a).toBe(99);
    expect(high.history).toHaveLength(0);
  });

  it("undoes one step at a time; undo on an empty history does nothing", () => {
    let s = run(initBoard(0, 0), plus("a"), plus("b"), minus("a"));
    expect([s.a, s.b]).toEqual([0, 1]);
    s = run(s, { type: "undo" });
    expect([s.a, s.b]).toEqual([1, 1]);
    s = run(s, { type: "undo" }, { type: "undo" });
    expect([s.a, s.b]).toEqual([0, 0]);
    expect(run(s, { type: "undo" })).toEqual(s);
  });

  it("swap only flips the sides", () => {
    const s = run(initBoard(0, 0), plus("a"));
    const swapped = run(s, { type: "swap" });
    expect(swapped).toEqual({ ...s, swapped: true });
  });

  it("set puts a score and keeps the previous one in history", () => {
    const s = run(initBoard(2, 1), { type: "set", a: 25, b: 20 });
    expect([s.a, s.b]).toEqual([25, 20]);
    expect(run(s, { type: "undo" })).toMatchObject({ a: 2, b: 1 });
  });
});

describe("classifyGesture", () => {
  it("tells a tap from swipes; short or sideways moves count for nothing", () => {
    expect(classifyGesture(3, -4)).toBe("tap");
    expect(classifyGesture(0, -45)).toBe("up");
    expect(classifyGesture(5, 40)).toBe("down");
    expect(classifyGesture(60, -35)).toBeNull();
    expect(classifyGesture(0, -20)).toBeNull();
  });
});

describe("pickStartScore", () => {
  const server = { a: 3, b: 2, updatedAt: "2026-12-12T15:00:00Z" };
  it("takes the device score when it is newer than the server's", () => {
    expect(pickStartScore(server, { a: 7, b: 5, at: "2026-12-12T15:01:00Z" })).toEqual({ a: 7, b: 5, fromLocal: true });
  });
  it("takes the server score otherwise; no score yet is 0", () => {
    expect(pickStartScore(server, { a: 7, b: 5, at: "2026-12-12T14:59:00Z" })).toEqual({ a: 3, b: 2, fromLocal: false });
    expect(pickStartScore({ a: null, b: null, updatedAt: "x" }, null)).toEqual({ a: 0, b: 0, fromLocal: false });
  });
});

describe("boardGoneText", () => {
  it("names a round finished or cancelled elsewhere", () => {
    expect(boardGoneText(new Error("round not playing"))).toBe("Партию уже завершили или отменили");
    expect(boardGoneText({ message: "round not playing" })).toBe("Партию уже завершили или отменили");
  });
  it("names a closed board", () => {
    const e = new Error("Табло этой игры уже закрыто");
    e.name = "BoardClosedError";
    expect(boardGoneText(e)).toBe("Табло этой игры уже закрыто");
  });
  it("leaves network errors alone", () => {
    expect(boardGoneText(new TypeError("Failed to fetch"))).toBeNull();
  });
});
