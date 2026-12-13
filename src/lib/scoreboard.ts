/** Scoreboard rules: points, undo, sides, gestures. No React, no network. */

export type Side = "a" | "b";

export interface BoardState {
  a: number;
  b: number;
  /** Earlier scores, oldest first: «Отменить» steps back through them. */
  history: Array<[number, number]>;
  /** Team B on the first half. */
  swapped: boolean;
}

export type BoardAction =
  | { type: "point"; side: Side; delta: 1 | -1 }
  | { type: "undo" }
  | { type: "swap" }
  | { type: "set"; a: number; b: number };

/** Where a scoreboard saves the score; admin and guest pass their own. */
export interface BoardApi {
  setScore(roundId: string, a: number, b: number): Promise<void>;
  finish(roundId: string, a: number, b: number): Promise<void>;
  cancel(roundId: string): Promise<void>;
}

const MAX = 99;
const clamp = (n: number) => Math.min(MAX, Math.max(0, n));

export function initBoard(a: number, b: number): BoardState {
  return { a: clamp(a), b: clamp(b), history: [], swapped: false };
}

export function boardReducer(s: BoardState, action: BoardAction): BoardState {
  switch (action.type) {
    case "point": {
      const next = clamp(s[action.side] + action.delta);
      if (next === s[action.side]) return s;
      return { ...s, [action.side]: next, history: [...s.history, [s.a, s.b]] };
    }
    case "undo": {
      const prev = s.history.at(-1);
      if (!prev) return s;
      return { ...s, a: prev[0], b: prev[1], history: s.history.slice(0, -1) };
    }
    case "swap":
      return { ...s, swapped: !s.swapped };
    case "set": {
      const a = clamp(action.a);
      const b = clamp(action.b);
      if (a === s.a && b === s.b) return s;
      return { ...s, a, b, history: [...s.history, [s.a, s.b]] };
    }
  }
}

export type Gesture = "tap" | "up" | "down" | null;

const TAP = 10;
const SWIPE = 30;

/** A finger move (dx, dy in px; up is negative) as a tap, a swipe or nothing. */
export function classifyGesture(dx: number, dy: number): Gesture {
  if (Math.abs(dx) < TAP && Math.abs(dy) < TAP) return "tap";
  if (Math.abs(dy) <= Math.abs(dx)) return null;
  if (dy <= -SWIPE) return "up";
  if (dy >= SWIPE) return "down";
  return null;
}

/**
 * The score to start from: the device's while the server has not got it yet
 * (`synced: false`), otherwise the server's. No clock comparison, so a phone
 * clock running fast cannot bring back an old score. A copy saved before the
 * flag existed falls back to comparing times.
 */
export function pickStartScore(
  server: { a: number | null; b: number | null; updatedAt: string },
  local: { a: number; b: number; at: string; synced?: boolean } | null,
): { a: number; b: number; fromLocal: boolean } {
  const localWins =
    local != null &&
    (local.synced === undefined ? Date.parse(local.at) > Date.parse(server.updatedAt) : !local.synced);
  if (local && localWins) return { a: local.a, b: local.b, fromLocal: true };
  return { a: server.a ?? 0, b: server.b ?? 0, fromLocal: false };
}

const BISHKEK_OFFSET_MS = 6 * 60 * 60 * 1000; // UTC+6, no daylight saving

/**
 * «Табло на вечер» is open from 00:00 of the game day to 06:00 the next day
 * in Bishkek, never for a cancelled game. Same as `board_link_open` in SQL.
 */
export function boardLinkOpen(gameDate: string, status: string, now: Date = new Date()): boolean {
  if (status === "cancelled") return false;
  const opens = Date.parse(`${gameDate}T00:00:00Z`) - BISHKEK_OFFSET_MS;
  const closes = opens + 30 * 60 * 60 * 1000;
  const t = now.getTime();
  return t >= opens && t < closes;
}

/**
 * Errors the server will keep giving however often we retry: the round was
 * finished or cancelled on another device, or the link closed. Returns the
 * text to show, or null for anything that may pass on retry (network).
 */
export function boardGoneText(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const e = err as { name?: unknown; message?: unknown };
  if (e.name === "BoardClosedError") return "Табло этой игры уже закрыто";
  if (typeof e.message === "string" && e.message.includes("round not playing")) {
    return "Партию уже завершили или отменили";
  }
  if (typeof e.message === "string" && e.message.includes("round not found")) {
    return "Партию уже удалили или отменили";
  }
  return null;
}
