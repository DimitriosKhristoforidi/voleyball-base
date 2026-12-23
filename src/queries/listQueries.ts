import { useQuery, type QueryClient } from "@tanstack/react-query";
import { gameParticipantsService, gamesService } from "@/services/gamesService";
import { playersService } from "@/services/playersService";
import { receiptsService } from "@/services/receiptsService";
import { venuesService } from "@/services/venuesService";
import { qk } from "./keys";
import { debtAmounts, type DebtAmounts } from "@/lib/debts";
import { dueDebts } from "@/lib/payments";
import { todayInBishkek } from "@/lib/date";
import type { EffectiveSkillsRow, GameDetail, GameWithVenue, Player, UnpaidParticipant } from "@/types/domain";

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
  /** Debts of games from today back (a future game is not owed yet). */
  unpaid: UnpaidParticipant[];
  /** What each of those debts is, by participant id. */
  debtAmounts: DebtAmounts;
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
      const due = dueDebts(unpaid, todayInBishkek());
      const nextId = upcoming[0]?.id;
      const debtGameIds = [...new Set(due.map((u) => u.game_id))].filter((id) => id !== nextId);
      const [next, ...debtGames] = await Promise.all([
        nextId ? gamesService.getDetail(nextId) : Promise.resolve(null),
        ...debtGameIds.map((id) => gamesService.getDetail(id)),
      ]);
      const details = [next, ...debtGames].filter((g): g is GameDetail => g != null);
      return {
        upcoming,
        next,
        unpaid: due,
        debtAmounts: debtAmounts(details),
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

type WithId = { id: string };

/** A deleted game leaves the lists and the home screen at once, not after a refetch. */
export function dropGameFromCache(client: QueryClient, gameId: string): void {
  client.removeQueries({ queryKey: qk.game(gameId) });
  client.setQueriesData<WithId[]>({ queryKey: qk.all.games }, (list) => list?.filter((g) => g.id !== gameId));
  client.setQueryData<DashboardRaw>(qk.dashboard, (d) =>
    d
      ? {
          ...d,
          upcoming: d.upcoming.filter((g) => g.id !== gameId),
          next: d.next?.id === gameId ? null : d.next,
          unpaid: d.unpaid.filter((u) => u.game_id !== gameId),
        }
      : d,
  );
  void client.invalidateQueries({ queryKey: qk.all.games, refetchType: "none" });
  void client.invalidateQueries({ queryKey: qk.dashboard, refetchType: "none" });
}

type WithRoster = { participants?: { player_id: string; player: Player }[] };

function withPlayer<T extends WithRoster>(g: T, player: Player): T {
  if (!g.participants?.some((p) => p.player_id === player.id)) return g;
  return {
    ...g,
    participants: g.participants.map((p) => (p.player_id === player.id ? { ...p, player: { ...p.player, ...player } } : p)),
  };
}

/** An edited player shows in cached games at once; the games refetch when opened. */
export function patchPlayerInGames(client: QueryClient, player: Player): void {
  client.setQueriesData<WithRoster | null>({ queryKey: qk.all.gameDetails }, (g) => (g ? withPlayer(g, player) : g));
  client.setQueriesData<WithRoster[]>({ queryKey: qk.all.games }, (list) => list?.map((g) => withPlayer(g, player)));
  void client.invalidateQueries({ queryKey: qk.all.gameDetails, refetchType: "none" });
  void client.invalidateQueries({ queryKey: qk.all.games, refetchType: "none" });
}
