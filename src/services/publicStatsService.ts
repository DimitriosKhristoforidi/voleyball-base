import { supabase } from "@/lib/supabase";
import type { PublicPlayer, PublicStats } from "@/types/domain";

/** Public (no-login) stats: effective skills and attendance, no private data. */
export const publicStatsService = {
  async getStats(): Promise<PublicStats> {
    const { data, error } = await supabase.rpc("get_public_stats");
    if (error) throw error;
    return data as unknown as PublicStats;
  },

  async getPlayer(id: string): Promise<PublicPlayer | null> {
    const { data, error } = await supabase.rpc("get_public_player", { p_player_id: id });
    if (error) throw error;
    return (data as unknown as PublicPlayer | null) ?? null;
  },
};
