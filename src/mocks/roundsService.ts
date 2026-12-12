import type * as Real from "../services/roundsService";
import type { GameRound, PlayerRounds } from "@/types/domain";
import { db, sleep, uid } from "./data";

type MockRound = Omit<GameRound, "players"> & { players: { participant_id: string; team_id: string }[] };

const NOT_GOING = new Set(["cancelled", "absent", "waitlist"]);

function snapshot(gameId: string, teamA: string, teamB: string) {
  return db.participants
    .filter((p) => p.game_id === gameId && (p.team_id === teamA || p.team_id === teamB) && !NOT_GOING.has(p.status))
    .map((p) => ({ participant_id: p.id, team_id: p.team_id! }));
}

function nameOf(participantId: string): string {
  const gp = db.participants.find((p) => p.id === participantId);
  return db.players.find((p) => p.id === gp?.player_id)?.full_name ?? "";
}

// Demo: five finished rounds in today's game (enough for «Чаще выигрывает с»).
const SCORES: [number, number][] = [[25, 21], [18, 25], [25, 23], [25, 19], [22, 25]];
const rounds: MockRound[] = SCORES.map(([a, b], i) => ({
  id: `round-${i + 1}`,
  game_id: "game-today",
  team_a_id: "t1",
  team_b_id: "t2",
  score_a: a,
  score_b: b,
  status: "finished",
  started_at: new Date(Date.now() - (100 - i * 20) * 60_000).toISOString(),
  finished_at: new Date(Date.now() - (90 - i * 20) * 60_000).toISOString(),
  players: snapshot("game-today", "t1", "t2"),
}));

export const roundsService: typeof Real.roundsService = {
  async listByGame(gameId) {
    await sleep();
    return rounds
      .filter((r) => r.game_id === gameId)
      .sort((a, b) => a.started_at.localeCompare(b.started_at))
      .map((r) => ({ ...r, players: r.players.map((p) => ({ ...p, full_name: nameOf(p.participant_id) })) }));
  },
  async start(gameId, teamA, teamB) {
    await sleep();
    if (rounds.some((r) => r.game_id === gameId && r.status === "playing")) {
      throw new Error('duplicate key value violates unique constraint "game_rounds_one_playing"');
    }
    const id = uid("round");
    rounds.push({
      id,
      game_id: gameId,
      team_a_id: teamA,
      team_b_id: teamB,
      score_a: null,
      score_b: null,
      status: "playing",
      started_at: new Date().toISOString(),
      finished_at: null,
      players: [],
    });
    return id;
  },
  async finish(roundId, scoreA, scoreB) {
    await sleep();
    const r = rounds.find((x) => x.id === roundId)!;
    if (r.status === "playing") r.players = snapshot(r.game_id, r.team_a_id, r.team_b_id);
    Object.assign(r, { score_a: scoreA, score_b: scoreB, status: "finished", finished_at: r.finished_at ?? new Date().toISOString() });
  },
  async remove(roundId) {
    await sleep();
    const i = rounds.findIndex((r) => r.id === roundId);
    if (i >= 0) rounds.splice(i, 1);
  },
};

/** Same numbers get_public_player computes (window and cancelled games aside). */
export function mockPlayerRounds(playerId: string): PlayerRounds {
  const playerOf = (participantId: string) => db.participants.find((p) => p.id === participantId)?.player_id;
  const mine = rounds.flatMap((r) => {
    const me = r.players.find((p) => playerOf(p.participant_id) === playerId);
    if (r.status !== "finished" || !me) return [];
    const aWon = r.score_a! > r.score_b!;
    return [{ r, team: me.team_id, won: me.team_id === r.team_a_id ? aWon : !aWon }];
  });
  const together = new Map<string, { played: number; won: number }>();
  for (const m of mine) {
    for (const p of m.r.players) {
      const pid = playerOf(p.participant_id);
      if (p.team_id !== m.team || !pid || pid === playerId) continue;
      const t = together.get(pid) ?? { played: 0, won: 0 };
      t.played += 1;
      if (m.won) t.won += 1;
      together.set(pid, t);
    }
  }
  const partners = [...together]
    .filter(([, t]) => t.played >= 5)
    .map(([player_id, t]) => ({ player_id, full_name: db.players.find((p) => p.id === player_id)?.full_name ?? "", ...t }))
    .sort((a, b) => b.won / b.played - a.won / a.played || b.played - a.played)
    .slice(0, 3);
  return { played: mine.length, won: mine.filter((m) => m.won).length, partners };
}
