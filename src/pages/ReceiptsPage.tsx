import { formatDateTimeRu } from "@/lib/date";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ReceiptText, X } from "lucide-react";
import {
  AppModal,
  AppSelect,
  ButtonStack,
  Banner,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ScreenHeader,
  SkeletonGroup,
  SkeletonList,
  TapToggle,
} from "@/components/ui";
import { PageContainer } from "@/components/layout/PageContainer";
import { ReceiptsSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { ReceiptImage } from "@/components/receipts/ReceiptImage";
import { receiptsService } from "@/services/receiptsService";
import { gameParticipantsService } from "@/services/gamesService";
import { round2 } from "@/lib/payments";
import { usePlayers } from "@/queries/listQueries";
import { useReceiptDebts, useReceiptsForReview } from "@/queries/adminQueries";
import { qk } from "@/queries/keys";
import { formatDateShortRu } from "@/lib/date";
import { formatMoney } from "@/lib/roster";
import type { PaymentReceipt, Player } from "@/types/domain";

/** /receipts — receipts the bot could not settle on its own. */
export default function ReceiptsPage() {
  const client = useQueryClient();
  const query = useReceiptsForReview();
  const players = (usePlayers().data ?? []).filter((p) => p.is_active);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const loadError = query.error instanceof Error ? query.error.message : null;

  const header = <ScreenHeader back="/" title="Чеки" subtitle="Бот не смог сам отметить оплату" />;
  if (query.isPending) {
    return (
      <PageContainer narrow>
        {header}
        <ReceiptsSkeleton />
      </PageContainer>
    );
  }
  const receipts = query.data ?? [];

  const done = (id: string, message: string) => {
    client.setQueryData<PaymentReceipt[]>(qk.receipts, (list) => (list ?? []).filter((r) => r.id !== id));
    // Paid shares change debts, games and the home screen counters.
    void client.invalidateQueries({ queryKey: qk.dashboard, refetchType: "none" });
    void client.invalidateQueries({ queryKey: qk.all.gameDetails, refetchType: "none" });
    void client.invalidateQueries({ queryKey: qk.all.games, refetchType: "none" });
    void client.invalidateQueries({ queryKey: qk.all.receiptDebts });
    setError(null);
    setNotice(message);
  };

  return (
    <PageContainer narrow>
      {header}
      {(error ?? loadError) && <Banner tone="danger" className="mb-3">{error ?? loadError}</Banner>}
      {notice && <Banner tone="success" className="mb-3">{notice}</Banner>}
      {receipts.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="Чеков на проверку нет"
          description="Сюда попадают чеки, которые бот не смог сам сопоставить с долгами."
        />
      ) : (
        <div className="flex flex-col gap-3">
          {receipts.map((r) => (
            <ReceiptCard
              key={r.id}
              receipt={r}
              players={players}
              onDone={(message) => done(r.id, message)}
              onError={(message) => {
                setNotice(null);
                setError(message);
              }}
            />
          ))}
        </div>
      )}
    </PageContainer>
  );
}

function sentAt(iso: string): string {
  return formatDateTimeRu(iso);
}

interface ReceiptCardProps {
  receipt: PaymentReceipt;
  players: Player[];
  onDone: (message: string) => void;
  onError: (message: string) => void;
}

function ReceiptCard({ receipt: r, players, onDone, onError }: ReceiptCardProps) {
  const [chosen, setChosen] = useState<string | null>(null);
  const playerId = r.player?.id ?? chosen;
  const debtsQuery = useReceiptDebts(playerId);
  const debts = playerId ? (debtsQuery.data ?? null) : null;
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [confirmDismiss, setConfirmDismiss] = useState(false);

  // A new player: start over; exactly one debt is ticked for you.
  useEffect(() => {
    setSelected(debts && debts.length === 1 ? new Set([debts[0].participant_id]) : new Set());
  }, [playerId, debts]);

  useEffect(() => {
    if (debtsQuery.error) {
      onError(debtsQuery.error instanceof Error ? debtsQuery.error.message : "Не удалось посчитать долги");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- report each error once
  }, [debtsQuery.error]);

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  /** `partial`: the receipt sum for one debt it does not cover; the rest stays owed. */
  async function markPaid(partial: number | null = null) {
    if (!debts || selected.size === 0) return;
    setBusy(true);
    try {
      const chosenDebts = debts.filter((d) => selected.has(d.participant_id));
      for (const d of chosenDebts) {
        await gameParticipantsService.update(d.participant_id, {
          has_paid: partial == null,
          paid_amount: round2(d.paid + (partial ?? d.remaining)),
          payment_method: "bank_transfer",
          payment_note: "Чек в Telegram",
        });
      }
      await receiptsService.resolve(r.id, "resolved", {
        playerId: r.player ? undefined : (chosen ?? undefined),
        participantIds: chosenDebts.map((d) => d.participant_id),
      });
      onDone("Оплата отмечена");
    } catch (e) {
      onError(e instanceof Error ? e.message : "Не удалось отметить оплату");
    } finally {
      setBusy(false);
    }
  }

  const total = (debts ?? [])
    .filter((d) => selected.has(d.participant_id))
    .reduce((sum, d) => sum + d.remaining, 0);
  const currency = debts?.[0]?.currency ?? "KGS";
  // One sum in the receipt, less than the one ticked debt: offer to record just that sum.
  const receiptSum = r.amounts_found?.length === 1 ? r.amounts_found[0] : null;
  const partial =
    selected.size === 1 && receiptSum != null && receiptSum > 0 && receiptSum < total - 0.005 ? receiptSum : null;

  return (
    <article>
      <Card className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="truncate text-base font-semibold">{r.player?.full_name ?? "Незнакомый в Telegram"}</h2>
          <span className="shrink-0 text-sm text-muted">{sentAt(r.created_at)}</span>
        </div>
        {r.reason && <p className="text-sm">{r.reason}</p>}
        <p className="text-sm text-muted">
          {r.amounts_found == null
            ? "Бот не читал сумму: чек на проверке без разбора"
            : r.amounts_found.length > 0
              ? `Суммы в чеке: ${r.amounts_found.join(" · ")}`
              : "Сумму в чеке найти не удалось"}
        </p>

        <ReceiptImage receiptId={r.id} className="max-h-[260px]" onClick={() => setZoom(true)} />

        {!r.player && (
          <AppSelect
            label="Кто прислал?"
            value={chosen}
            onChange={setChosen}
            placeholder="Выберите игрока"
            options={players.map((p) => ({ id: p.id, label: p.full_name }))}
          />
        )}

        {!playerId ? (
          <p className="text-sm text-muted">Выберите игрока, чтобы увидеть его долги</p>
        ) : debts === null ? (
          <SkeletonGroup>
            <SkeletonList rows={2} trailing="round" subtitle={false} />
          </SkeletonGroup>
        ) : debts.length === 0 ? (
          <p className="text-sm text-muted">Долгов нет</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {debts.map((d) => (
              <li key={d.participant_id} className="flex items-center justify-between gap-3">
                <span className="text-sm">
                  {formatDateShortRu(d.game_date)}
                  <span className="ml-2 font-semibold">{formatMoney(d.remaining, d.currency)}</span>
                </span>
                <TapToggle
                  label={`Оплачено за ${formatDateShortRu(d.game_date)}`}
                  tone="money"
                  pressed={selected.has(d.participant_id)}
                  disabled={busy}
                  onToggle={() => toggle(d.participant_id)}
                >
                  <Check />
                </TapToggle>
              </li>
            ))}
          </ul>
        )}

        <ButtonStack>
          {playerId && debts && debts.length > 0 && (
            <Button variant="money" loading={busy} disabled={selected.size === 0} onClick={() => void markPaid()}>
              <Check />
              {selected.size > 0 ? `Отметить оплату · ${formatMoney(total, currency)}` : "Отметить оплату"}
            </Button>
          )}
          {partial != null && (
            <Button variant="secondary" className="bg-background hover:bg-border" disabled={busy} onClick={() => void markPaid(partial)}>
              Только {formatMoney(partial, currency)} из чека · долг {formatMoney(round2(total - partial), currency)}
            </Button>
          )}
          <Button variant="ghost" disabled={busy} onClick={() => setConfirmDismiss(true)}>
            <X />
            Отклонить
          </Button>
        </ButtonStack>
      </Card>

      <AppModal isOpen={zoom} onOpenChange={setZoom} title="Чек" size="md">
        <ReceiptImage receiptId={r.id} />
      </AppModal>
      <ConfirmDialog
        isOpen={confirmDismiss}
        title="Отклонить чек?"
        description="Оплата не будет отмечена, чек уйдёт из списка."
        confirmLabel="Отклонить чек"
        destructive
        onClose={() => setConfirmDismiss(false)}
        onConfirm={async () => {
          try {
            await receiptsService.resolve(r.id, "dismissed");
            onDone("Чек отклонён");
          } catch (e) {
            onError(e instanceof Error ? e.message : "Не удалось отклонить чек");
          }
        }}
      />
    </article>
  );
}
