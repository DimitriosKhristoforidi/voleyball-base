/**
 * Effective skills = peer average (1..10) over the last 90 days once a player
 * has at least 3 ratings; otherwise the player has no skills (source "none").
 * Callers pass ratings of non-cancelled games only.
 * Mirrors public.player_effective_skills() in the SQL migrations.
 */
import {
  PLAYER_ALL_SKILL_FIELDS,
  PLAYER_RATING_DEFAULT,
  PLAYER_SKILL_MAX,
  type SkillScores,
  type SkillSource,
  type SkillValues,
} from "@/types/domain";
import { daysBetween } from "./dayMath";

export const PEER_MIN = 3;
export const PEER_WINDOW_DAYS = 90;

const round1 = (x: number) => Math.round(x * 10 + 1e-9) / 10;

const noSkills = () =>
  Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, null])) as SkillValues;

export function effectiveSkills(
  peer: { game_date: string; skills: SkillScores }[],
  todayIso: string,
): { skills: SkillValues; peer_count: number; source: SkillSource } {
  const recent = peer.filter((r) => daysBetween(r.game_date, todayIso) <= PEER_WINDOW_DAYS);
  if (recent.length < PEER_MIN) {
    return { skills: noSkills(), peer_count: recent.length, source: "none" };
  }
  const skills = {} as SkillValues;
  for (const f of PLAYER_ALL_SKILL_FIELDS) {
    skills[f] = round1(recent.reduce((acc, r) => acc + r.skills[f], 0) / recent.length);
  }
  return { skills, peer_count: recent.length, source: "peers" };
}

/** Mean of the set skills, 0.1 precision; null when nothing is set. */
export function overallRating(skills: SkillValues): number | null {
  const set = PLAYER_ALL_SKILL_FIELDS.map((f) => skills[f]).filter((v): v is number => v != null);
  return set.length ? round1(set.reduce((a, b) => a + b, 0) / set.length) : null;
}

export function groupAverage(list: SkillValues[]): SkillValues {
  const out = {} as SkillValues;
  for (const f of PLAYER_ALL_SKILL_FIELDS) {
    const vals = list.map((s) => s[f]).filter((v): v is number => v != null);
    out[f] = vals.length ? round1(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
  }
  return out;
}

/** Rating-card prefill: rounded, clamped to 1..10, unknown → 5. */
export function prefillScore(v: number | null): number {
  if (v == null) return PLAYER_RATING_DEFAULT;
  return Math.min(PLAYER_SKILL_MAX, Math.max(1, Math.round(v)));
}
