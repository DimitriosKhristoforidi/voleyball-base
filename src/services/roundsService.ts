import { supabase } from "@/lib/supabase";
import type { GameRound } from "@/types/domain";

type Row = Omit<GameRound, "players"> & {
  game_round_players: {
    player_id: string;
    team_id: string;
    player: { full_name: string } | null;
  }[];
};

/** Rounds of a game: matches between two of its teams, oldest first. */
export const roundsService = {
  async listByGame(gameId: string): Promise<GameRound[]> {
    const { data, error } = await supabase
      .from("game_rounds")
      .select(
        "id, game_id, team_a_id, team_b_id, score_a, score_b, status, started_at, finished_at, updated_at, game_round_players ( player_id, team_id, player:players ( full_name ) )",
      )
      .eq("game_id", gameId)
      .order("started_at", { ascending: true });
    if (error) throw error;
    return ((data ?? []) as unknown as Row[]).map(({ game_round_players, ...r }) => ({
      ...r,
      players: game_round_players.map((p) => ({
        player_id: p.player_id,
        team_id: p.team_id,
        full_name: p.player?.full_name ?? "",
      })),
    }));
  },

  async start(gameId: string, teamA: string, teamB: string): Promise<string> {
    const { data, error } = await supabase.rpc("start_round", {
      p_game_id: gameId,
      p_team_a: teamA,
      p_team_b: teamB,
    });
    if (error) throw error;
    return data as string;
  },

  /** Playing round: snapshot the lineups and save the score. Finished: fix the score. */
  async finish(roundId: string, scoreA: number, scoreB: number): Promise<void> {
    const { error } = await supabase.rpc("finish_round", {
      p_round_id: roundId,
      p_score_a: scoreA,
      p_score_b: scoreB,
    });
    if (error) throw error;
  },

  /** The score of the playing round, as it changes (absolute values: a repeat is safe). */
  async setScore(roundId: string, scoreA: number, scoreB: number): Promise<void> {
    const { error } = await supabase.rpc("set_round_score", {
      p_round_id: roundId,
      p_score_a: scoreA,
      p_score_b: scoreB,
    });
    if (error) throw error;
  },

  /** Token of the game's scoreboard link, if one was issued. */
  async getBoardLink(gameId: string): Promise<string | null> {
    const { data, error } = await supabase
      .from("game_board_links")
      .select("token")
      .eq("game_id", gameId)
      .maybeSingle();
    if (error) throw error;
    return (data as { token: string } | null)?.token ?? null;
  },

  /** A new scoreboard link; the old one stops working. */
  async issueBoardLink(gameId: string): Promise<string> {
    const { data, error } = await supabase.rpc("issue_board_link", { p_game_id: gameId });
    if (error) throw error;
    return data as string;
  },

  /** Cancel a playing round or delete a finished one. */
  async remove(roundId: string): Promise<void> {
    const { error } = await supabase.from("game_rounds").delete().eq("id", roundId);
    if (error) throw error;
  },
};
