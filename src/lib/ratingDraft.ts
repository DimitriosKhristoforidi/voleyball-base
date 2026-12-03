/** Per-device memory for the rating page: who I am and unfinished drafts. */
import type { RatingInput, SkillScores } from "@/types/domain";

export interface Draft {
  raterId: string;
  /** Index of the card the user was on. */
  index: number;
  /** Ratee id → scores, or "skip". */
  scores: Record<string, SkillScores | "skip">;
}

const DRAFT = (gameId: string) => `vb-rate-draft:${gameId}`;
const ME = "vb-rate-me";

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
export const loadMe = () => read(ME);
export const saveMe = (playerId: string) => write(ME, playerId);

/** Rated players in card order; skipped and never-opened ones are left out. */
export function buildSubmission(order: string[], scores: Draft["scores"]): RatingInput[] {
  return order.flatMap((id) => {
    const s = scores[id];
    return s && s !== "skip" ? [{ ratee_id: id, ...s }] : [];
  });
}
