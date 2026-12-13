import type * as Real from "../services/receiptsService";
import type { PaymentReceipt } from "@/types/domain";
import { db, sleep } from "./data";
import { isUnpaidDebt } from "@/lib/payments";

export const RECEIPT_GONE: typeof Real.RECEIPT_GONE = "Чек больше недоступен в Telegram";

const ago = (min: number) => new Date(Date.now() - min * 60_000).toISOString();

let receipts: PaymentReceipt[] = [
  {
    id: "rc-1",
    created_at: ago(25),
    status: "needs_review",
    reason: "Сумма в чеке не подходит к долгам",
    player: { id: "p3", full_name: db.players.find((p) => p.id === "p3")?.full_name ?? "Игрок" },
    telegram_user_id: 1001,
    amounts_found: [450],
    amount_paid: null,
    participant_ids: [],
  },
  {
    id: "rc-2",
    created_at: ago(180),
    status: "needs_review",
    reason: "Незнакомый отправитель в Telegram",
    player: null,
    telegram_user_id: 2002,
    amounts_found: [500, 30],
    amount_paid: null,
    participant_ids: [],
  },
  {
    // Paid by the bot: shows up as «Чек» in the participant sheet.
    id: "rc-3",
    created_at: ago(600),
    status: "auto_paid",
    reason: null,
    player: { id: "p4", full_name: db.players.find((p) => p.id === "p4")?.full_name ?? "Игрок" },
    telegram_user_id: 1004,
    amounts_found: [400],
    amount_paid: 400,
    participant_ids: db.participants
      .filter((p) => p.game_id === "game-today" && p.player_id === "p4")
      .map((p) => p.id),
  },
];

/** A receipt-looking picture drawn in place. */
const DEMO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420" viewBox="0 0 300 420"><rect width="300" height="420" fill="#fff"/><text x="150" y="60" font-family="sans-serif" font-size="22" text-anchor="middle" fill="#111">Перевод выполнен</text><text x="150" y="130" font-family="sans-serif" font-size="40" font-weight="700" text-anchor="middle" fill="#111">450 сом</text><g fill="#999" font-family="sans-serif" font-size="16"><text x="24" y="210">Получатель</text><text x="24" y="250">Комиссия: 0 сом</text><text x="24" y="290">Дата: сегодня</text></g></svg>`;

export const receiptsService: typeof Real.receiptsService = {
  async listForReview() {
    await sleep(300);
    return receipts.filter((r) => r.status === "needs_review");
  },
  async countForReview() {
    await sleep(150);
    return receipts.filter((r) => r.status === "needs_review").length;
  },
  async forParticipant(participantId) {
    await sleep(150);
    return receipts.find((r) => r.participant_ids.includes(participantId)) ?? null;
  },
  async unpaidGameIds(playerId) {
    await sleep(150);
    const ids = db.participants
      .filter((p) => p.player_id === playerId && isUnpaidDebt(p))
      .map((p) => p.game_id)
      .filter((id) => db.games.find((g) => g.id === id)?.status !== "cancelled");
    return [...new Set(ids)];
  },
  async image() {
    await sleep(400);
    return new Blob([DEMO_SVG], { type: "image/svg+xml" });
  },
  async resolve(id, status, opts = {}) {
    await sleep(250);
    receipts = receipts.map((r) => {
      if (r.id !== id) return r;
      const player = opts.playerId
        ? { id: opts.playerId, full_name: db.players.find((p) => p.id === opts.playerId)?.full_name ?? "" }
        : r.player;
      return { ...r, status, player, participant_ids: opts.participantIds ?? r.participant_ids };
    });
  },
};
