/** Mock-mode equivalents of the SQL views/RPCs, built on the shared TS rules. */
import { attendanceStats } from "@/lib/attendance";
import { todayISO } from "@/lib/date";
import { effectiveSkills, groupAverage, overallRating } from "@/lib/skills";
import {
  PLAYER_ALL_SKILL_FIELDS,
  type EffectiveSkillsRow,
  type Player,
  type PublicPlayerStats,
  type SkillScores,
  type SkillValues,
} from "@/types/domain";
import { db } from "./data";

function manualSkills(p: Player): SkillValues {
  return Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, p[f]])) as SkillValues;
}

export function effectiveFor(p: Player): EffectiveSkillsRow {
  const peer = db.ratings
    .filter((r) => r.ratee_id === p.id)
    .map((r) => ({
      game_date: db.games.find((g) => g.id === r.game_id)?.game_date ?? "1970-01-01",
      skills: Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, r[f]])) as SkillScores,
    }));
  return { player_id: p.id, ...effectiveSkills(manualSkills(p), peer, todayISO()) };
}

export function publicRow(p: Player): PublicPlayerStats {
  const eff = effectiveFor(p);
  const attended = new Set(
    db.participants.filter((x) => x.player_id === p.id && x.status === "attended").map((x) => x.game_id),
  );
  const a = attendanceStats(db.games, attended, todayISO());
  return {
    id: p.id,
    full_name: p.full_name,
    positions: p.positions ?? [],
    skills: eff.skills,
    rating: overallRating(eff.skills),
    peer_count: eff.peer_count,
    source: eff.source,
    attended_90: a.attended_90,
    games_90: a.games_90,
    games_total: a.games_total,
  };
}

export function recentFor(p: Player) {
  const attended = new Set(
    db.participants.filter((x) => x.player_id === p.id && x.status === "attended").map((x) => x.game_id),
  );
  return attendanceStats(db.games, attended, todayISO()).recent;
}

export function groupAvg(): SkillValues {
  return groupAverage(db.players.filter((p) => p.is_active).map((p) => effectiveFor(p).skills));
}
