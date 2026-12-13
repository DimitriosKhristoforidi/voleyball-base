import { supabase } from "@/lib/supabase";
import type { IdentityStart, IdentityStatus } from "@/types/domain";

/** Public (no-login) «confirm who you are via Telegram». */
export const identityService = {
  async start(playerId: string): Promise<IdentityStart> {
    const { data, error } = await supabase.rpc("identity_start", { p_player_id: playerId });
    if (error) throw error;
    return data as unknown as IdentityStart;
  },

  async status(challenge: string, secret: string): Promise<IdentityStatus> {
    const { data, error } = await supabase.rpc("identity_status", { p_challenge: challenge, p_secret: secret });
    if (error) throw error;
    return data as unknown as IdentityStatus;
  },

  /** The player this device secret is confirmed for, or null (expired, forgotten, player gone). */
  async check(secret: string): Promise<string | null> {
    const { data, error } = await supabase.rpc("identity_check", { p_secret: secret });
    if (error) throw error;
    return (data as unknown as { player_id: string } | null)?.player_id ?? null;
  },

  async forget(secret: string): Promise<void> {
    const { error } = await supabase.rpc("identity_forget", { p_secret: secret });
    if (error) throw error;
  },
};
