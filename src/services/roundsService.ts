import { supabase } from "@/lib/supabase";
import type { GameRound } from "@/types/domain";

type Row = Omit<GameRound, "players"> & {
  game_round_players: {
    participant_id: string;
    team_id: string;
    participant: { player: { full_name: string } | null } | null;
  }[];
};

/** Rounds of a game: matches between two of its teams, oldest first. */
export const roundsService = {
  async listByGame(gameId: string): Promise<GameRound[]> {
    const { data, error } = await supabase
      .from("game_rounds")
      .select(
        "id, game_id, team_a_id, team_b_id, score_a, score_b, status, started_at, finished_at, game_round_players ( participant_id, team_id, participant:game_participants ( player:players ( full_name ) ) )",
      )
      .eq("game_id", gameId)
      .order("started_at", { ascending: true });
    if (error) throw error;
    return ((data ?? []) as unknown as Row[]).map(({ game_round_players, ...r }) => ({
      ...r,
      players: game_round_players.map((p) => ({
        participant_id: p.participant_id,
        team_id: p.team_id,
        full_name: p.participant?.player?.full_name ?? "",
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

  /** Cancel a playing round or delete a finished one. */
  async remove(roundId: string): Promise<void> {
    const { error } = await supabase.from("game_rounds").delete().eq("id", roundId);
    if (error) throw error;
  },
};
