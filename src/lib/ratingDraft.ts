/** Per-device memory for the rating page: who I am and unfinished drafts. */
import type { DeviceMe, RatingInput, SkillScores } from "@/types/domain";

export interface Draft {
  raterId: string;
  /** Index of the card the user was on. */
  index: number;
  /** Ratee id → confirmed scores («Дальше») or "skip". Only these are submitted. */
  scores: Record<string, SkillScores | "skip">;
  /** Ratee id → edits on a card not yet confirmed. Shown on the card, never submitted. */
  edits?: Record<string, SkillScores>;
}

/** v2: the 1..10 scale; drafts from the old 1..5 page are ignored. */
const DRAFT = (gameId: string) => `vb-rate-draft:v2:${gameId}`;
const ME = "vb-me";
/** Before Telegram confirmation the device stored just a player id; that is not proof of who it is. */
const OLD_ME = "vb-rate-me";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string | null) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* private mode / blocked storage: just don't persist */
  }
}

export function loadDraft(gameId: string): Draft | null {
  const raw = read(DRAFT(gameId));
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as Draft;
    return typeof d?.raterId === "string" && typeof d.index === "number" && d.scores ? d : null;
  } catch {
    return null;
  }
}
export const saveDraft = (gameId: string, d: Draft) => write(DRAFT(gameId), JSON.stringify(d));
export const clearDraft = (gameId: string) => write(DRAFT(gameId), null);
/** The confirmed player of this device and their secret; the old unconfirmed memory is dropped. */
export function loadMe(): DeviceMe | null {
  write(OLD_ME, null);
  const raw = read(ME);
  if (!raw) return null;
  try {
    const m = JSON.parse(raw) as DeviceMe;
    return typeof m?.playerId === "string" && typeof m.secret === "string" ? m : null;
  } catch {
    return null;
  }
}
export const saveMe = (me: DeviceMe) => write(ME, JSON.stringify(me));
/** «Это не я»: the device stops assuming who is rating. */
export const forgetMe = () => write(ME, null);

export type WhoView =
  | { kind: "me"; playerId: string }
  | { kind: "done"; playerId: string }
  | { kind: "all" };

/**
 * What the «Кто ты?» screen shows. A remembered player who attended sees only
 * their own name (or «уже оценил»); otherwise the full list of attendees.
 */
export function whoView(players: { id: string; already_rated: boolean }[], rememberedId: string | null): WhoView {
  const me = rememberedId ? players.find((p) => p.id === rememberedId) : undefined;
  if (!me) return { kind: "all" };
  return me.already_rated ? { kind: "done", playerId: me.id } : { kind: "me", playerId: me.id };
}

/** Rated players in card order; skipped and never-opened ones are left out. */
export function buildSubmission(order: string[], scores: Draft["scores"]): RatingInput[] {
  return order.flatMap((id) => {
    const s = scores[id];
    return s && s !== "skip" ? [{ ratee_id: id, ...s }] : [];
  });
}

/** What the card shows: pending edit → confirmed scores → prefill. */
export function cardValues(d: Draft, rateeId: string, prefill: SkillScores): SkillScores {
  const confirmed = d.scores[rateeId];
  return d.edits?.[rateeId] ?? (confirmed && confirmed !== "skip" ? confirmed : prefill);
}

/** Change a score on a card; it stays pending until the card is confirmed. */
export function editCard(d: Draft, rateeId: string, values: SkillScores): Draft {
  return { ...d, edits: { ...d.edits, [rateeId]: values } };
}

/** «Дальше» (scores) or «Пропустить» ("skip"): fixes the card and drops its pending edit. */
export function confirmCard(d: Draft, rateeId: string, mark: SkillScores | "skip"): Draft {
  const { [rateeId]: _dropped, ...edits } = d.edits ?? {};
  return { ...d, scores: { ...d.scores, [rateeId]: mark }, edits };
}
