import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, ExternalLink, ReceiptText, UserMinus } from "lucide-react";
import {
  AppModal,
  AppSwitch,
  Avatar,
  Button,
  PillGroup,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui";
import { PositionChips } from "@/components/players/PositionChips";
import {
  formatHoursRu,
  minutesToHoursString,
  partialTimeOptions,
  type ParticipantPayment,
} from "@/lib/payments";
import { currencyLabel, formatMoney } from "@/lib/roster";
import { telegramHref } from "@/lib/players";
import {
  PARTICIPANT_STATUS_LABEL_RU,
  PARTICIPANT_STATUSES,
  PAYMENT_METHOD_LABEL_RU,
  PAYMENT_METHODS,
  type ParticipantStatus,
  type ParticipantWithPlayer,
  type PaymentMethod,
} from "@/types/domain";
import { CommitField } from "./CommitField";
import { ReceiptImage } from "@/components/receipts/ReceiptImage";
import { receiptsService } from "@/services/receiptsService";

interface ParticipantSheetProps {
  participant: ParticipantWithPlayer | null;
  payment: ParticipantPayment | undefined;
  currency: string;
  gameDurationMinutes: number | null;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onStatus: (s: ParticipantStatus) => void;
  onBillable: (v: boolean) => void;
  onHoursBlur: (raw: string) => void;
  /** null = the whole game. */
  onPlayedPick: (minutes: number | null) => void;
  onAmountBlur: (raw: string) => void;
  onMethod: (m: PaymentMethod | null) => void;
  onRemove: () => void;
}


export function ParticipantSheet({
  participant: p,
  payment,
  currency,
  gameDurationMinutes,
  pending,
  onOpenChange,
  onStatus,
  onBillable,
  onHoursBlur,
  onPlayedPick,
  onAmountBlur,
  onMethod,
  onRemove,
}: ParticipantSheetProps) {
  return (
    <Sheet open={p != null} onOpenChange={onOpenChange}>
      <SheetContent side="auto" aria-describedby={undefined}>
        {p && (
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pb-6 pt-5">
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-border md:hidden" />
            <div className="flex items-center gap-3 pr-12">
              <Avatar name={p.player.full_name} className="size-12 text-base" />
              <div className="min-w-0">
                <SheetTitle className="truncate text-lg font-bold">
                  {p.player.full_name}
                </SheetTitle>
                <SheetDescription className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-muted">
                  <Link to={`/players/${p.player_id}`} className="underline-offset-4 hover:underline">
                    Профиль
                  </Link>
                  {telegramHref(p.player) && (
                    <a
                      href={telegramHref(p.player)!}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
                    >
                      Telegram
                      <ExternalLink className="size-3" />
                    </a>
                  )}
                </SheetDescription>
              </div>
            </div>
            {p.player.positions && p.player.positions.length > 0 && (
              <PositionChips positions={p.player.positions} className="mt-3" />
            )}

            <Section title="Статус">
              <PillGroup
                label="Статус"
                value={p.status}
                disabled={pending}
                onChange={(v) => v && onStatus(v)}
                options={PARTICIPANT_STATUSES.map((s) => ({ value: s, label: PARTICIPANT_STATUS_LABEL_RU[s] }))}
              />
            </Section>

            <Section title="Сколько играл">
              {gameDurationMinutes != null && (
                <PlayedTimePills
                  durationMinutes={gameDurationMinutes}
                  playedMinutes={p.played_minutes}
                  disabled={pending}
                  onPick={onPlayedPick}
                />
              )}
              <CommitField
                className={gameDurationMinutes != null ? "mt-3" : undefined}
                ariaLabel="Сыграл, часов"
                step="0.25"
                min="0"
                suffix="ч"
                disabled={pending}
                placeholder={gameDurationMinutes != null ? "Другое время" : undefined}
                // Only a time the pills above do not show: no duplicate «1» under «1 ч».
                value={
                  p.played_minutes != null &&
                  p.played_minutes !== gameDurationMinutes &&
                  !partialTimeOptions(gameDurationMinutes).includes(p.played_minutes)
                    ? minutesToHoursString(p.played_minutes)
                    : ""
                }
                onCommit={onHoursBlur}
              />
              <p className="mt-2 text-[13px] text-muted">
                Стоимость делится по сыгранным часам: кто ушёл раньше, платит меньше, остальные
                чуть больше.
              </p>
              <div className="mt-3">
                <AppSwitch
                  isSelected={p.is_billable}
                  isDisabled={pending}
                  onChange={onBillable}
                  label="Учитывать в оплате"
                />
              </div>
            </Section>

            <Section title="Оплата">
              <div className="mb-2 text-sm text-muted">
                {payment && payment.owed_amount > 0
                  ? `Должен ${formatMoney(payment.owed_amount, currency)}`
                  : "Долга нет"}
              </div>
              <CommitField
                ariaLabel="Сумма оплаты"
                step="1"
                min="0"
                suffix={currencyLabel(currency)}
                disabled={pending}
                value={p.paid_amount != null ? String(p.paid_amount) : ""}
                onCommit={onAmountBlur}
              />
              <PillGroup
                label="Способ оплаты"
                className="mt-3"
                value={p.payment_method}
                disabled={pending}
                allowEmpty
                onChange={onMethod}
                options={PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABEL_RU[m] }))}
              />
              <ParticipantReceipt participantId={p.id} hasPaid={p.has_paid} />
            </Section>

            <Button variant="danger-soft" size="lg" className="mt-8" onClick={onRemove}>
              <UserMinus />
              Убрать из игры
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** «Вся игра» plus half-hour steps below it; a custom time leaves none selected. */
function PlayedTimePills({
  durationMinutes,
  playedMinutes,
  disabled,
  onPick,
}: {
  durationMinutes: number;
  playedMinutes: number | null;
  disabled: boolean;
  onPick: (minutes: number | null) => void;
}) {
  const steps = partialTimeOptions(durationMinutes);
  const full = playedMinutes == null || playedMinutes === durationMinutes;
  const value = full ? "full" : steps.includes(playedMinutes) ? String(playedMinutes) : null;
  return (
    <PillGroup
      label="Сколько играл"
      value={value}
      disabled={disabled}
      onChange={(v) => v && onPick(v === "full" ? null : Number(v))}
      options={[
        { value: "full", label: `Вся игра · ${formatHoursRu(durationMinutes)} ч` },
        ...steps.map((m) => ({ value: String(m), label: `${formatHoursRu(m)} ч` })),
      ]}
    />
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <h3 className="mb-2.5 text-[13px] font-semibold uppercase tracking-wide text-muted">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** «Чек» row when the payment came with a receipt sent to the bot. */
function ParticipantReceipt({ participantId, hasPaid }: { participantId: string; hasPaid: boolean }) {
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    setReceiptId(null);
    receiptsService
      .forParticipant(participantId)
      .then((r) => alive && setReceiptId(r?.id ?? null))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [participantId, hasPaid]);

  if (!receiptId) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 flex w-full items-center gap-3 rounded-xl bg-surface-secondary px-3 py-2.5 text-left text-sm"
      >
        <ReceiptText className="size-5 shrink-0 text-muted" />
        <span className="flex-1 font-medium">Чек</span>
        <ChevronRight className="size-4 shrink-0 text-muted" />
      </button>
      <AppModal isOpen={open} onOpenChange={setOpen} title="Чек" size="md">
        <ReceiptImage receiptId={receiptId} />
      </AppModal>
    </>
  );
}
