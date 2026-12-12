/** All cache keys in one place: invalidate a prefix to refresh everything under it. */
export const qk = {
  game: (id: string) => ["game", id] as const,
  rounds: (gameId: string) => ["rounds", gameId] as const,
  boardLink: (gameId: string) => ["boardLink", gameId] as const,
  board: (token: string) => ["board", token] as const,
  activePlayers: ["players", "active"] as const,
  players: ["players", "all"] as const,
  player: (id: string) => ["player", id] as const,
  effectiveSkills: ["effectiveSkills"] as const,
  games: (range: string) => ["games", range] as const,
  venues: ["venues"] as const,
  dashboard: ["dashboard"] as const,
  public: (...parts: string[]) => ["public", ...parts] as const,
};
