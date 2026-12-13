import { supabase } from "@/lib/supabase";
import { NOT_GOING_STATUSES_FILTER } from "@/lib/payments";
import type { PaymentReceipt, ReceiptStatus } from "@/types/domain";

const COLUMNS =
  "id, created_at, status, reason, telegram_user_id, amounts_found, amount_paid, participant_ids, player:players(id, full_name)";

/** Thrown by `image` when Telegram no longer has the file (HTTP 410). */
export const RECEIPT_GONE = "Чек больше недоступен в Telegram";

type Row = Omit<PaymentReceipt, "amounts_found" | "participant_ids" | "amount_paid" | "status"> & {
  status: string;
  amounts_found: (number | string)[] | null;
  participant_ids: string[] | null;
  amount_paid: number | string | null;
};

function toReceipt(r: Row): PaymentReceipt {
  return {
    ...r,
    status: r.status as ReceiptStatus,
    amounts_found: r.amounts_found == null ? null : r.amounts_found.map(Number),
    participant_ids: r.participant_ids ?? [],
    amount_paid: r.amount_paid == null ? null : Number(r.amount_paid),
  };
}

export const receiptsService = {
  /** Receipts the bot handed to admins, newest first. */
  async listForReview(): Promise<PaymentReceipt[]> {
    const { data, error } = await supabase
      .from("payment_receipts")
      .select(COLUMNS)
      .eq("status", "needs_review")
      .order("created_at", { ascending: false });
    if (error) throw error;
    return ((data ?? []) as unknown as Row[]).map(toReceipt);
  },

  async countForReview(): Promise<number> {
    const { count, error } = await supabase
      .from("payment_receipts")
      .select("id", { count: "exact", head: true })
      .eq("status", "needs_review");
    if (error) throw error;
    return count ?? 0;
  },

  /** The latest receipt that paid this participation, if any. */
  async forParticipant(participantId: string): Promise<PaymentReceipt | null> {
    const { data, error } = await supabase
      .from("payment_receipts")
      .select(COLUMNS)
      .contains("participant_ids", [participantId])
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) throw error;
    const row = ((data ?? []) as unknown as Row[])[0];
    return row ? toReceipt(row) : null;
  },

  /** Game ids where the player has an unpaid, billable share (cancelled games skipped). */
  async unpaidGameIds(playerId: string): Promise<string[]> {
    const { data, error } = await supabase
      .from("game_participants")
      .select("game_id, game:games!inner(status)")
      .eq("player_id", playerId)
      .eq("has_paid", false)
      .eq("is_billable", true)
      .not("status", "in", NOT_GOING_STATUSES_FILTER)
      .neq("game.status", "cancelled");
    if (error) throw error;
    return [...new Set((data ?? []).map((r) => String(r.game_id)))];
  },

  /** The receipt file, fetched from Telegram by the `receipt-file` function. */
  async image(id: string): Promise<Blob> {
    const { data } = await supabase.auth.getSession();
    const res = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/receipt-file?id=${encodeURIComponent(id)}`,
      {
        headers: {
          Authorization: `Bearer ${data.session?.access_token ?? ""}`,
          apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
        },
      },
    );
    if (res.status === 410) throw new Error(RECEIPT_GONE);
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(body?.error ?? "Не удалось загрузить чек");
    }
    return res.blob();
  },

  async resolve(
    id: string,
    status: "resolved" | "dismissed",
    opts: { playerId?: string; participantIds?: string[] } = {},
  ): Promise<void> {
    const { error } = await supabase.rpc("resolve_receipt", {
      p_id: id,
      p_status: status,
      p_player_id: opts.playerId ?? null,
      p_participant_ids: opts.participantIds ?? null,
    });
    if (error) throw error;
  },
};
