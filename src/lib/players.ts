import { PLAYER_POSITION_LABEL_RU, isPlayerPosition, type Player } from "@/types/domain";

/** "Связующий, Либеро" — readable list of a player's positions. */
export function positionsText(positions: string[] | null): string {
  return (positions ?? [])
    .map((p) => (isPlayerPosition(p) ? PLAYER_POSITION_LABEL_RU[p] : p))
    .join(", ");
}

export function telegramHref(player: Pick<Player, "telegram_url" | "telegram_username">): string | null {
  if (player.telegram_url) return player.telegram_url;
  const h = player.telegram_username?.replace(/^@/, "");
  return h ? `https://t.me/${h}` : null;
}
