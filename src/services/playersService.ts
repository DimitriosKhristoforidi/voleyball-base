import { supabase } from "@/lib/supabase";
import {
  PLAYER_ALL_SKILL_FIELDS,
  type EffectiveSkillsRow,
  type Player,
  type PlayerInsert,
  type PlayerUpdate,
  type SkillValues,
} from "@/types/domain";

export const playersService = {
  /** Effective skills (peer average, or none) for every player. */
  async listEffectiveSkills(): Promise<EffectiveSkillsRow[]> {
    const { data, error } = await supabase.rpc("player_effective_skills");
    if (error) throw error;
    return (data ?? []).map((r) => ({
      player_id: r.player_id,
      skills: Object.fromEntries(
        PLAYER_ALL_SKILL_FIELDS.map((f) => [f, r[f] == null ? null : Number(r[f])]),
      ) as SkillValues,
      peer_count: r.peer_count,
      source: r.source === "peers" ? "peers" : "none",
    }));
  },

  async list(options?: {
    onlyActive?: boolean;
    search?: string;
  }): Promise<Player[]> {
    let query = supabase
      .from("players")
      .select("*")
      .order("is_active", { ascending: false })
      .order("full_name", { ascending: true });

    if (options?.onlyActive) {
      query = query.eq("is_active", true);
    }

    if (options?.search && options.search.trim().length > 0) {
      const term = `%${options.search.trim()}%`;
      query = query.or(
        `full_name.ilike.${term},telegram_username.ilike.${term},telegram_url.ilike.${term}`,
      );
    }

    const { data, error } = await query;
    if (error) throw error;
    return data ?? [];
  },

  async getById(id: string): Promise<Player | null> {
    const { data, error } = await supabase
      .from("players")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data;
  },

  async create(payload: PlayerInsert): Promise<Player> {
    const { data, error } = await supabase
      .from("players")
      .insert(payload)
      .select("*")
      .single();
    if (error) throw error;
    return data;
  },

  async update(id: string, payload: PlayerUpdate): Promise<Player> {
    const { data, error } = await supabase
      .from("players")
      .update(payload)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw error;
    return data;
  },

  async setActive(id: string, isActive: boolean): Promise<Player> {
    return playersService.update(id, { is_active: isActive });
  },

  /**
   * Hard delete. Will be blocked by FK if the player has game participations,
   * because game_participants.player_id uses ON DELETE RESTRICT.
   */
  async remove(id: string): Promise<void> {
    const { error } = await supabase.from("players").delete().eq("id", id);
    if (error) throw error;
  },

  /** The bot's newcomer is a real new player: drop the «Из Telegram» mark. */
  async markReviewed(id: string): Promise<Player> {
    return playersService.update(id, { pending_review: false });
  },

  /** Merge a duplicate into an existing player (games, ratings, Telegram link move over). */
  async merge(fromId: string, intoId: string): Promise<void> {
    const { error } = await supabase.rpc("merge_players", { p_from: fromId, p_into: intoId });
    if (error) throw error;
  },
};
