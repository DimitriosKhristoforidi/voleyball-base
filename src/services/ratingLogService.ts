import { supabase } from "@/lib/supabase";
import { toLogGames, toLogSubmissions, type RawGameSubmission, type RawSubmission } from "@/lib/ratingLog";
import type { RatingAccess, RatingAccessRow, RatingLogGame, RatingLogSubmission } from "@/types/domain";

/**
 * Who rated whom. RLS lets only the owner and admins the owner picked read the
 * rating tables; for everyone else the queries return no rows.
 */
export const ratingLogService = {
  async getAccess(): Promise<RatingAccess> {
    const { data, error } = await supabase.rpc("my_rating_access");
    if (error) throw error;
    return (data as unknown as RatingAccess | null) ?? { can_view: false, is_owner: false };
  },

  async listGames(): Promise<RatingLogGame[]> {
    const { data, error } = await supabase
      .from("rating_submissions")
      .select("game_id, game:games(game_date, start_time, venue:venues(name))");
    if (error) throw error;
    return toLogGames((data ?? []) as unknown as RawGameSubmission[]);
  },

  async getGameLog(gameId: string): Promise<RatingLogSubmission[]> {
    const { data, error } = await supabase
      .from("rating_submissions")
      .select("id, rater_id, created_at, rater:players!rater_id(full_name), player_ratings(*, ratee:players!ratee_id(full_name))")
      .eq("game_id", gameId);
    if (error) throw error;
    return toLogSubmissions((data ?? []) as unknown as RawSubmission[]);
  },

  /** Owner only (throws not_owner otherwise). */
  async listAccess(): Promise<RatingAccessRow[]> {
    const { data, error } = await supabase.rpc("list_rating_access");
    if (error) throw error;
    return data ?? [];
  },

  /** Owner only; the owner's own access cannot be removed (owner_locked). */
  async setAccess(userId: string, canView: boolean): Promise<void> {
    const { error } = await supabase.rpc("set_rating_access", { p_user_id: userId, p_can_view: canView });
    if (error) throw error;
  },
};
