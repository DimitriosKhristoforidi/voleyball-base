import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { debtItems } from "@/lib/telegramPreview";
import { gamesService } from "@/services/gamesService";
import { paymentQrService } from "@/services/paymentQrService";
import { ratingLogService } from "@/services/ratingLogService";
import { receiptsService } from "@/services/receiptsService";
import type { RatingAccess } from "@/types/domain";
import { qk } from "./keys";

const NO_ACCESS: RatingAccess = { can_view: false, is_owner: false };

/** The signed-in admin's rating-log access; null while it loads. Cleared on sign-out with the cache. */
export function useRatingAccess(): RatingAccess | null {
  const { session } = useAuth();
  const userId = session?.user.id ?? "";
  const q = useQuery({
    queryKey: qk.ratingAccess(userId),
    queryFn: () => ratingLogService.getAccess().catch(() => NO_ACCESS),
    enabled: userId !== "",
  });
  return q.data ?? null;
}

export function useRatingGames(enabled: boolean) {
  return useQuery({ queryKey: qk.ratingGames, queryFn: () => ratingLogService.listGames(), enabled });
}

export function useRatingLog(gameId: string, enabled: boolean) {
  return useQuery({
    queryKey: qk.ratingLog(gameId),
    queryFn: async () => {
      const [log, game] = await Promise.all([
        ratingLogService.getGameLog(gameId),
        gamesService.getById(gameId),
      ]);
      return { log, game };
    },
    enabled,
  });
}

export function useRatingAccessList(enabled: boolean) {
  return useQuery({ queryKey: qk.ratingAccessList, queryFn: () => ratingLogService.listAccess(), enabled });
}

export function usePaymentQr() {
  return useQuery({ queryKey: qk.paymentQr, queryFn: () => paymentQrService.getMine() });
}

export function useReceiptsForReview() {
  return useQuery({ queryKey: qk.receipts, queryFn: () => receiptsService.listForReview() });
}

export interface ReceiptDebt {
  participant_id: string;
  game_date: string;
  remaining: number;
  paid: number;
  currency: string;
}

/** Unpaid shares of a player, oldest game first. */
export async function loadReceiptDebts(playerId: string): Promise<ReceiptDebt[]> {
  const ids = await receiptsService.unpaidGameIds(playerId);
  const details = await Promise.all(ids.map((id) => gamesService.getDetail(id)));
  return details
    .flatMap((g) => {
      if (!g) return [];
      const mine = new Map(g.participants.filter((p) => p.player_id === playerId).map((p) => [p.id, p]));
      return debtItems(g)
        .filter((d) => mine.has(d.participant_id))
        .map((d) => ({
          participant_id: d.participant_id,
          game_date: d.game_date,
          remaining: d.amount,
          paid: Number(mine.get(d.participant_id)?.paid_amount ?? 0),
          currency: d.currency,
        }));
    })
    .sort((a, b) => a.game_date.localeCompare(b.game_date));
}

export function useReceiptDebts(playerId: string | null) {
  return useQuery({
    queryKey: qk.receiptDebts(playerId ?? ""),
    queryFn: () => loadReceiptDebts(playerId!),
    enabled: playerId != null,
    staleTime: 0,
  });
}
