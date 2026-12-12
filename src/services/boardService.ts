import { supabase } from "@/lib/supabase";
import type { BoardView } from "@/types/domain";

/** The link expired, was replaced, or the game was cancelled. */
export class BoardClosedError extends Error {
  constructor() {
    super("Табло этой игры уже закрыто");
    this.name = "BoardClosedError";
  }
}

function check(error: { message?: string } | null) {
  if (!error) return;
  if (error.message?.includes("board_closed")) throw new BoardClosedError();
  throw error;
}

/** Scoreboard by link: anyone with the token, no sign-in (RPC board_*). */
export const boardService = {
  async get(token: string): Promise<BoardView> {
    const { data, error } = await supabase.rpc("board_get", { p_token: token });
    check(error);
    return data as unknown as BoardView;
  },

  async start(token: string, teamA: string, teamB: string): Promise<string> {
    const { data, error } = await supabase.rpc("board_start_round", {
      p_token: token,
      p_team_a: teamA,
      p_team_b: teamB,
    });
    check(error);
    return data as string;
  },

  async setScore(token: string, roundId: string, scoreA: number, scoreB: number): Promise<void> {
    const { error } = await supabase.rpc("board_set_score", {
      p_token: token,
      p_round_id: roundId,
      p_score_a: scoreA,
      p_score_b: scoreB,
    });
    check(error);
  },

  async finish(token: string, roundId: string, scoreA: number, scoreB: number): Promise<void> {
    const { error } = await supabase.rpc("board_finish_round", {
      p_token: token,
      p_round_id: roundId,
      p_score_a: scoreA,
      p_score_b: scoreB,
    });
    check(error);
  },

  async cancel(token: string, roundId: string): Promise<void> {
    const { error } = await supabase.rpc("board_cancel_round", { p_token: token, p_round_id: roundId });
    check(error);
  },
};
