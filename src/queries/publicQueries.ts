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
  });
}
