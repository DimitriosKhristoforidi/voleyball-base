import { useQuery, type QueryClient } from "@tanstack/react-query";
import { gameParticipantsService, gamesService } from "@/services/gamesService";
import { playersService } from "@/services/playersService";
import { receiptsService } from "@/services/receiptsService";
import { venuesService } from "@/services/venuesService";
import { qk } from "./keys";
import type { EffectiveSkillsRow, GameDetail, GameWithVenue, UnpaidParticipant } from "@/types/domain";

export function usePlayers() {
  return useQuery({ queryKey: qk.players, queryFn: () => playersService.list() });
}

/** Raw rows; the game screen reads the same key as a map. */
export function useEffectiveRows() {
  return useQuery({
    queryKey: qk.effectiveSkills,
    queryFn: () => playersService.listEffectiveSkills().catch(() => [] as EffectiveSkillsRow[]),
  });
}

export function usePlayer(id: string) {
  return useQuery({ queryKey: qk.player(id), queryFn: () => playersService.getById(id) });
}

export function useVenues() {
  return useQuery({ queryKey: qk.venues, queryFn: () => venuesService.list() });
}

export function useGamesList(range: "upcoming" | "past", enabled = true) {
  return useQuery({
    queryKey: qk.games(range),
    queryFn: () => gamesService.listWithParticipants({ range }),
    enabled,
  });
}

export interface DashboardRaw {
  upcoming: GameWithVenue[];
  next: GameDetail | null;
  unpaid: UnpaidParticipant[];
  newcomers: number;
  receipts: number;
}

export function useDashboard() {
  return useQuery({
    queryKey: qk.dashboard,
    queryFn: async (): Promise<DashboardRaw> => {
      const [upcoming, unpaid, players, receipts] = await Promise.all([
        gamesService.listUpcoming(10),
        gameParticipantsService.listUnpaid(),
        playersService.list().catch(() => []),
        receiptsService.countForReview().catch(() => 0),
      ]);
      const next = upcoming[0] ? await gamesService.getDetail(upcoming[0].id) : null;
      return {
        upcoming,
        next,
        unpaid,
        newcomers: players.filter((p) => p.pending_review).length,
        receipts,
      };
    },
  });
}

/** Any change to players: lists, cards, skills and the home screen counters. */
export async function invalidatePlayers(client: QueryClient): Promise<void> {
  await Promise.all([
    client.invalidateQueries({ queryKey: qk.all.players }),
    client.invalidateQueries({ queryKey: qk.all.playerCards }),
    client.invalidateQueries({ queryKey: qk.effectiveSkills }),
    client.invalidateQueries({ queryKey: qk.dashboard }),
  ]);
}

/** Any change to games: both lists and the home screen. */
export async function invalidateGames(client: QueryClient): Promise<void> {
  await Promise.all([
    client.invalidateQueries({ queryKey: qk.all.games }),
    client.invalidateQueries({ queryKey: qk.dashboard }),
  ]);
}

/** After merging a duplicate: it is gone everywhere, including game rosters. */
export async function afterMerge(client: QueryClient, duplicateId: string): Promise<void> {
  client.removeQueries({ queryKey: qk.player(duplicateId) });
  await Promise.all([
    invalidatePlayers(client),
    client.invalidateQueries({ queryKey: qk.all.gameDetails }),
    invalidateGames(client),
  ]);
}
