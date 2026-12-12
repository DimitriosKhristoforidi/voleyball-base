import { useQuery } from "@tanstack/react-query";
import { publicStatsService } from "@/services/publicStatsService";
import { gamesService } from "@/services/gamesService";
import { qk } from "./keys";

export function usePublicStats() {
  return useQuery({ queryKey: qk.public("stats"), queryFn: () => publicStatsService.getStats() });
}

export function usePublicPlayer(id: string) {
  return useQuery({ queryKey: qk.public("player", id), queryFn: () => publicStatsService.getPlayer(id) });
}

export function usePublicGame(id: string) {
  return useQuery({
    queryKey: qk.public("game", id),
    queryFn: () => gamesService.getPublicView(id),
    enabled: id !== "",
    // Live score: every 5 s while a round is being played.
    refetchInterval: (query) => (query.state.data?.rounds.some((r) => r.status === "playing") ? 5000 : false),
  });
}

/** «Игры» tab; refreshes every 5 s while a round is being played somewhere. */
export function usePublicGames() {
  return useQuery({
    queryKey: qk.public("games"),
    queryFn: () => gamesService.getPublicList(),
    refetchInterval: (query) =>
      [...(query.state.data?.upcoming ?? []), ...(query.state.data?.past ?? [])].some((g) => g.playing) ? 5000 : false,
  });
}
