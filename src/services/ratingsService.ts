import { supabase } from "@/lib/supabase";
import type { Json } from "@/types/database";
import type { RatingInput, RatingSession } from "@/types/domain";
import { toRatingError } from "./ratingErrors";

export { RatingError } from "./ratingErrors";

/** Public (no-login) post-game rating. */
export const ratingsService = {
  async getSession(gameId: string): Promise<RatingSession | null> {
    const { data, error } = await supabase.rpc("get_rating_session", { p_game_id: gameId });
    if (error) throw error;
    return (data as unknown as RatingSession | null) ?? null;
  },

  /** Throws RatingError (already_rated, rating_closed, …) on a rejected submission. */
  async submit(gameId: string, raterId: string, ratings: RatingInput[]): Promise<void> {
    const { error } = await supabase.rpc("submit_ratings", {
      p_game_id: gameId,
      p_rater_id: raterId,
      p_ratings: ratings as unknown as Json,
    });
    if (error) throw toRatingError(error.message) ?? error;
  },
};

