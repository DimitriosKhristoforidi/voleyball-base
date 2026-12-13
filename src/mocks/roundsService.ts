import type * as Real from "../services/roundsService";
import type { GameRound, PlayerRounds } from "@/types/domain";
import { db, sleep, uid } from "./data";

type MockRound = Omit<GameRound, "players"> & { players: { player_id: string; team_id: string }[] };


/** Same rule as finish_round: «пришёл» members; someone in both teams counts for neither. */
function snapshot(gameId: string, teamA: string, teamB: string) {
  const here = new Set(
    db.participants.filter((p) => p.game_id === gameId && p.status === "attended").map((p) => p.player_id),
  );
  const rows = db.teamMembers.filter((m) => (m.team_id === teamA || m.team_id === teamB) && here.has(m.player_id));
  const inBoth = new Set(
    rows.filter((m) => m.team_id === teamA).map((m) => m.player_id).filter((id) => rows.some((r) => r.team_id === teamB && r.player_id === id)),
  );
  return rows.filter((m) => !inBoth.has(m.player_id)).map((m) => ({ player_id: m.player_id, team_id: m.team_id }));
}

function nameOf(playerId: string): string {
  return db.players.find((p) => p.id === playerId)?.full_name ?? "";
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
  updated_at: new Date(Date.now() - (90 - i * 20) * 60_000).toISOString(),
  players: snapshot("game-today", "t1", "t2"),
}));

/** Shared with the mock boardService: same rounds behind the link. */
export const mockRounds = rounds;
export { snapshot as mockSnapshot };

/** Scoreboard links per game (the demo game has one). */
export const mockBoardLinks = new Map<string, string>([["game-today", "demo-board"]]);

export function assertRoundScore(status: "playing" | "finished", a: number, b: number) {
  const ok = (n: number) => Number.isInteger(n) && n >= 0 && n <= 99;
  if (!ok(a) || !ok(b) || (status === "finished" && a === b)) {
    throw new Error('new row for relation "game_rounds" violates check constraint "game_rounds_score"');
  }
}

export const roundsService: typeof Real.roundsService = {
  async listByGame(gameId) {
    await sleep();
    return rounds
      .filter((r) => r.game_id === gameId)
      .sort((a, b) => a.started_at.localeCompare(b.started_at))
      .map((r) => ({ ...r, players: r.players.map((p) => ({ ...p, full_name: nameOf(p.player_id) })) }));
  },
  async start(gameId, teamA, teamB) {
    await sleep();
    // Same checks as SQL start_round.
    const inGame = (id: string) => db.teams.some((t) => t.id === id && t.game_id === gameId);
    if (teamA === teamB || !inGame(teamA) || !inGame(teamB)) throw new Error("team not in game");
    if (db.games.find((g) => g.id === gameId)?.status === "cancelled") throw new Error("game cancelled");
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
      updated_at: new Date().toISOString(),
      players: [],
    });
    return id;
  },
  async setScore(roundId, scoreA, scoreB) {
    await sleep();
    const r = rounds.find((x) => x.id === roundId);
    if (!r || r.status !== "playing") throw new Error("round not playing");
    assertRoundScore("playing", scoreA, scoreB);
    Object.assign(r, { score_a: scoreA, score_b: scoreB, updated_at: new Date().toISOString() });
  },
  async getBoardLink(gameId) {
    await sleep();
    return mockBoardLinks.get(gameId) ?? null;
  },
  async issueBoardLink(gameId) {
    await sleep();
    const token = uid("board");
    mockBoardLinks.set(gameId, token);
    return token;
  },
  async finish(roundId, scoreA, scoreB) {
    await sleep();
    const r = rounds.find((x) => x.id === roundId)!;
    assertRoundScore("finished", scoreA, scoreB);
    if (r.status === "playing") r.players = snapshot(r.game_id, r.team_a_id, r.team_b_id);
    Object.assign(r, { score_a: scoreA, score_b: scoreB, status: "finished", finished_at: r.finished_at ?? new Date().toISOString(), updated_at: new Date().toISOString() });
  },
  async remove(roundId) {
    await sleep();
    const i = rounds.findIndex((r) => r.id === roundId);
    if (i >= 0) rounds.splice(i, 1);
  },
};

/** Same numbers get_public_player computes (window and cancelled games aside). */
export function mockPlayerRounds(playerId: string): PlayerRounds {
  const mine = rounds.flatMap((r) => {
    const me = r.players.find((p) => p.player_id === playerId);
    if (r.status !== "finished" || !me) return [];
    const aWon = r.score_a! > r.score_b!;
    return [{ r, team: me.team_id, won: me.team_id === r.team_a_id ? aWon : !aWon }];
  });
  const together = new Map<string, { played: number; won: number }>();
  for (const m of mine) {
    for (const p of m.r.players) {
      const pid = p.player_id;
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
