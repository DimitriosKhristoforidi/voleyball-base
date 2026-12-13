/** Link that opens the Telegram bot with the one-time challenge; null when the bot is not configured. */
export function botConfirmLink(
  challenge: string,
  botUsername: string | undefined = import.meta.env.VITE_TELEGRAM_BOT_USERNAME,
): string | null {
  const bot = botUsername?.trim().replace(/^@/, "");
  return bot ? `https://t.me/${bot}?start=me_${challenge}` : null;
}

/** A confirmation in progress, kept so a reload (iPhone home-screen app) resumes it instead of starting over. */
export interface PendingConfirm {
  playerId: string;
  challenge: string;
  secret: string;
  startedAt: number;
}

const PENDING = "vb-identity-pending";
/** A challenge lives 10 minutes on the server; older ones are not worth resuming. */
export const PENDING_TTL_MS = 10 * 60 * 1000;

export function savePending(p: PendingConfirm) {
  try {
    localStorage.setItem(PENDING, JSON.stringify(p));
  } catch {
    /* private mode / blocked storage: just don't persist */
  }
}

export function clearPending() {
  try {
    localStorage.removeItem(PENDING);
  } catch {
    /* ignore */
  }
}

/** The pending confirmation for this player if it is fresh; anything else is dropped. */
export function loadPending(playerId: string, now: number = Date.now()): PendingConfirm | null {
  let raw: string | null;
  try {
    raw = localStorage.getItem(PENDING);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as PendingConfirm;
    if (
      p?.playerId === playerId &&
      typeof p.challenge === "string" &&
      typeof p.secret === "string" &&
      typeof p.startedAt === "number" &&
      now - p.startedAt >= 0 &&
      now - p.startedAt < PENDING_TTL_MS
    ) {
      return p;
    }
  } catch {
    /* broken entry */
  }
  clearPending();
  return null;
}
