/**
 * Effective skills = peer average over the last 90 days once a player has
 * at least 3 ratings, otherwise the admin's manual (starting) values.
 * Mirrors public.player_effective_skills() in the SQL migration.
 */
import {
  PLAYER_ALL_SKILL_FIELDS,
  type SkillScores,
  type SkillSource,
  type SkillValues,
} from "@/types/domain";
import { daysBetween } from "./dayMath";

export const PEER_MIN = 3;
export const PEER_WINDOW_DAYS = 90;

const round1 = (x: number) => Math.round(x * 10 + 1e-9) / 10;

export function effectiveSkills(
  manual: SkillValues,
  peer: { game_date: string; skills: SkillScores }[],
  todayIso: string,
): { skills: SkillValues; peer_count: number; source: SkillSource } {
  const recent = peer.filter((r) => daysBetween(r.game_date, todayIso) <= PEER_WINDOW_DAYS);
  if (recent.length < PEER_MIN) {
    return { skills: { ...manual }, peer_count: recent.length, source: "manual" };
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

/** Rating-card prefill: rounded, clamped to 1..5, unknown → 3. */
export function prefillScore(v: number | null): number {
  if (v == null) return 3;
  return Math.min(5, Math.max(1, Math.round(v)));
}
