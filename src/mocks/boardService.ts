import type * as Real from "../services/boardService";
import type { BoardView } from "@/types/domain";
import { boardLinkOpen } from "@/lib/scoreboard";
import { db, sleep, uid } from "./data";
import { assertRoundScore, mockBoardLinks, mockRounds, mockSnapshot } from "./roundsService";

/** Same rules as the board_* RPCs: a known token within its time window, a playing round of that game. */
export class BoardClosedError extends Error {
  constructor() {
    super("Табло этой игры уже закрыто");
    this.name = "BoardClosedError";
  }
}

function gameOf(token: string): string {
  for (const [gameId, t] of mockBoardLinks) {
    const game = db.games.find((g) => g.id === gameId);
    if (t === token && game && boardLinkOpen(game.game_date, game.status)) return gameId;
  }
  throw new BoardClosedError();
}

function playing(token: string, roundId: string) {
  const gameId = gameOf(token);
  const r = mockRounds.find((x) => x.id === roundId && x.game_id === gameId && x.status === "playing");
  if (!r) throw new Error("round not playing");
  return r;
}

export const boardService: typeof Real.boardService = {
  async get(token) {
    await sleep();
    const gameId = gameOf(token);
    const g = db.games.find((x) => x.id === gameId)!;
    const here = new Set(
      db.participants.filter((p) => p.game_id === gameId && p.status === "attended").map((p) => p.player_id),
    );
    const view: BoardView = {
      game: {
        id: g.id,
        title: g.title,
        game_date: g.game_date,
        start_time: g.start_time,
        end_time: g.end_time,
        status: g.status,
      },
      teams: db.teams
        .filter((t) => t.game_id === gameId)
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((t) => ({
          id: t.id,
          name: t.name,
          color: t.color,
          sort_order: t.sort_order,
          players: db.teamMembers
            .filter((m) => m.team_id === t.id && here.has(m.player_id))
            .map((m) => ({
              player_id: m.player_id,
              full_name: db.players.find((p) => p.id === m.player_id)?.full_name ?? "",
            })),
        })),
      rounds: mockRounds
        .filter((r) => r.game_id === gameId)
        .sort((a, b) => a.started_at.localeCompare(b.started_at))
        .map(({ players: _players, ...r }) => ({ ...r })),
    };
    return view;
  },
  async start(token, teamA, teamB) {
    await sleep();
    const gameId = gameOf(token);
    const ids = new Set(db.teams.filter((t) => t.game_id === gameId).map((t) => t.id));
    if (!ids.has(teamA) || !ids.has(teamB) || teamA === teamB) throw new Error("team not in game");
    if (mockRounds.some((r) => r.game_id === gameId && r.status === "playing")) {
      throw new Error('duplicate key value violates unique constraint "game_rounds_one_playing"');
    }
    const id = uid("round");
    const now = new Date().toISOString();
    mockRounds.push({
      id,
      game_id: gameId,
      team_a_id: teamA,
      team_b_id: teamB,
      score_a: null,
      score_b: null,
      status: "playing",
      started_at: now,
      finished_at: null,
      updated_at: now,
      players: [],
    });
    return id;
  },
  async setScore(token, roundId, a, b) {
    await sleep();
    const r = playing(token, roundId);
    assertRoundScore("playing", a, b);
    Object.assign(r, { score_a: a, score_b: b, updated_at: new Date().toISOString() });
  },
  async finish(token, roundId, a, b) {
    await sleep();
    const r = playing(token, roundId);
    assertRoundScore("finished", a, b);
    const now = new Date().toISOString();
    r.players = mockSnapshot(r.game_id, r.team_a_id, r.team_b_id);
    Object.assign(r, { score_a: a, score_b: b, status: "finished", finished_at: now, updated_at: now });
  },
  async cancel(token, roundId) {
    await sleep();
    const r = playing(token, roundId);
    mockRounds.splice(mockRounds.indexOf(r), 1);
  },
};
