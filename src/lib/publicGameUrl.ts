/**
 * Absolute URLs for the public (unauthenticated) pages.
 * Set VITE_PUBLIC_APP_URL in production if the app is served from a fixed domain.
 */
function base(): string {
  const configured = import.meta.env.VITE_PUBLIC_APP_URL as string | undefined;
  return (
    configured?.replace(/\/$/, "") ??
    (typeof window !== "undefined" ? window.location.origin : "")
  );
}

export function getPublicGameUrl(gameId: string): string {
  return `${base()}/games/${gameId}/view`;
}

export function getRateGameUrl(gameId: string): string {
  return `${base()}/games/${gameId}/rate`;
}

export function getStatsUrl(): string {
  return `${base()}/stats`;
}

export function getBoardUrl(token: string): string {
  return `${base()}/board/${token}`;
}
