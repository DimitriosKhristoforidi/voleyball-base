/** Mock-mode equivalents of the SQL views/RPCs, built on the shared TS rules. */
import { attendanceStats } from "@/lib/attendance";
import { todayInBishkek } from "@/lib/date";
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

export function effectiveFor(p: Player): EffectiveSkillsRow {
  const peer = db.ratings.flatMap((r) => {
    const g = db.games.find((x) => x.id === r.game_id);
    if (r.ratee_id !== p.id || !g || g.status === "cancelled") return [];
    return [{
      game_date: g.game_date,
      skills: Object.fromEntries(PLAYER_ALL_SKILL_FIELDS.map((f) => [f, r[f]])) as SkillScores,
    }];
  });
  return { player_id: p.id, ...effectiveSkills(peer, todayInBishkek()) };
}

export function publicRow(p: Player): PublicPlayerStats {
  const eff = effectiveFor(p);
  const attended = new Set(
    db.participants.filter((x) => x.player_id === p.id && x.status === "attended").map((x) => x.game_id),
  );
  const a = attendanceStats(db.games, attended, todayInBishkek());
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
  return attendanceStats(db.games, attended, todayInBishkek()).recent;
}

export function groupAvg(): SkillValues {
  // Players without effective skills are all-null, so groupAverage skips them.
  return groupAverage(db.players.filter((p) => p.is_active && !p.pending_review).map((p) => effectiveFor(p).skills));
}

/** Monthly average rating from teammates, same rules as get_public_player.history. */
export function historyFor(p: Player): { month: string; rating: number; count: number }[] {
  if (effectiveFor(p).source === "none") return [];
  const byMonth = new Map<string, { sum: number; n: number }>();
  for (const r of db.ratings) {
    const g = db.games.find((x) => x.id === r.game_id);
    if (r.ratee_id !== p.id || !g || g.status === "cancelled") continue;
    const month = g.game_date.slice(0, 7);
    const avg = PLAYER_ALL_SKILL_FIELDS.reduce((a, f) => a + Number(r[f]), 0) / PLAYER_ALL_SKILL_FIELDS.length;
    const cur = byMonth.get(month) ?? { sum: 0, n: 0 };
    byMonth.set(month, { sum: cur.sum + avg, n: cur.n + 1 });
  }
  return [...byMonth.entries()]
    .filter(([, v]) => v.n >= 3)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([month, v]) => ({ month, rating: Math.round((v.sum / v.n) * 10) / 10, count: v.n }));
}
