import { useEffect, useState } from "react";
import { Check, ReceiptText, X } from "lucide-react";
import {
  AppModal,
  AppSelect,
  Banner,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ScreenHeader,
  TapToggle,
} from "@/components/ui";
import { PageContainer } from "@/components/layout/PageContainer";
import { ReceiptsSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { ReceiptImage } from "@/components/receipts/ReceiptImage";
import { receiptsService } from "@/services/receiptsService";
import { gameParticipantsService, gamesService } from "@/services/gamesService";
import { playersService } from "@/services/playersService";
import { debtItems } from "@/lib/telegramPreview";
import { round2 } from "@/lib/payments";
import { formatDateShortRu } from "@/lib/date";
import { formatMoney } from "@/lib/roster";
import type { PaymentReceipt, Player } from "@/types/domain";

/** /receipts — receipts the bot could not settle on its own. */
export default function ReceiptsPage() {
  const [receipts, setReceipts] = useState<PaymentReceipt[] | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    receiptsService
      .listForReview()
      .then(setReceipts)
      .catch((e: unknown) => {
        setReceipts([]);
        setError(e instanceof Error ? e.message : "Не удалось загрузить чеки");
      });
    playersService
      .list()
      .then((list) => setPlayers(list.filter((p) => p.is_active)))
      .catch(() => setPlayers([]));
  }, []);

  if (receipts === null) return <ReceiptsSkeleton />;

  const done = (id: string, message: string) => {
    setReceipts((list) => (list ?? []).filter((r) => r.id !== id));
    setError(null);
    setNotice(message);
  };

  return (
    <PageContainer narrow>
      <ScreenHeader title="Чеки" subtitle="Бот не смог сам отметить оплату" />
      {error && <Banner tone="danger" className="mb-3">{error}</Banner>}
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

interface Debt {
  participant_id: string;
  game_date: string;
  remaining: number;
  paid: number;
  currency: string;
}

/** Unpaid shares of a player, oldest game first. */
async function loadDebts(playerId: string): Promise<Debt[]> {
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

function sentAt(iso: string): string {
  return new Date(iso).toLocaleString("ru-RU", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Bishkek",
  });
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
  const [debts, setDebts] = useState<Debt[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [confirmDismiss, setConfirmDismiss] = useState(false);

  useEffect(() => {
    setDebts(null);
    setSelected(new Set());
    if (!playerId) return;
    let alive = true;
    loadDebts(playerId)
      .then((list) => alive && setDebts(list))
      .catch((e: unknown) => {
        if (!alive) return;
        setDebts([]);
        onError(e instanceof Error ? e.message : "Не удалось посчитать долги");
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the player changes
  }, [playerId]);

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function markPaid() {
    if (!debts || selected.size === 0) return;
    setBusy(true);
    try {
      const chosenDebts = debts.filter((d) => selected.has(d.participant_id));
      for (const d of chosenDebts) {
        await gameParticipantsService.update(d.participant_id, {
          has_paid: true,
          paid_amount: round2(d.paid + d.remaining),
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

        <ReceiptImage receiptId={r.id} className="max-h-[360px]" onClick={() => setZoom(true)} />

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
          <p className="text-sm text-muted">Считаю долги…</p>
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

        <div className="flex flex-wrap gap-2">
          {playerId && debts && debts.length > 0 && (
            <Button variant="money" loading={busy} disabled={selected.size === 0} onClick={() => void markPaid()}>
              <Check />
              {selected.size > 0 ? `Отметить оплату · ${formatMoney(total, currency)}` : "Отметить оплату"}
            </Button>
          )}
          <Button variant="ghost" disabled={busy} onClick={() => setConfirmDismiss(true)}>
            <X />
            Отклонить
          </Button>
        </div>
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
