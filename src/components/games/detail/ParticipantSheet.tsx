import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, UserMinus } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { AppSwitch } from "@/components/ui/AppSwitch";
import { PositionChips } from "@/components/players/PositionChips";
import { formatMinutesRu } from "@/lib/date";
import { minutesToHoursString, type ParticipantPayment } from "@/lib/payments";
import { currencyLabel, formatMoney, initials } from "@/lib/roster";
import {
  PARTICIPANT_STATUS_LABEL_RU,
  PARTICIPANT_STATUSES,
  PAYMENT_METHOD_LABEL_RU,
  PAYMENT_METHODS,
  type ParticipantStatus,
  type ParticipantWithPlayer,
  type PaymentMethod,
  type Player,
} from "@/types/domain";
import { CommitField } from "./CommitField";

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
  onFullTime: () => void;
  onAmountBlur: (raw: string) => void;
  onMethod: (m: PaymentMethod | null) => void;
  onRemove: () => void;
}

const pill =
  "h-10 rounded-full px-4 text-sm data-[state=on]:border-accent data-[state=on]:bg-accent data-[state=on]:text-accent-foreground";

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
  onFullTime,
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
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-surface-secondary text-base font-semibold">
                {initials(p.player.full_name)}
              </span>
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
              <ToggleGroup
                type="single"
                value={p.status}
                disabled={pending}
                onValueChange={(v) => v && onStatus(v as ParticipantStatus)}
              >
                {PARTICIPANT_STATUSES.map((s) => (
                  <ToggleGroupItem key={s} value={s} className={pill}>
                    {PARTICIPANT_STATUS_LABEL_RU[s]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </Section>

            <Section title="Время">
              <div className="flex items-center gap-2">
                <CommitField
                  className="flex-1"
                  ariaLabel="Сыграл, часов"
                  step="0.25"
                  min="0"
                  suffix="ч"
                  disabled={pending}
                  placeholder={
                    gameDurationMinutes != null
                      ? `${minutesToHoursString(gameDurationMinutes)} (вся игра)`
                      : undefined
                  }
                  value={minutesToHoursString(p.played_minutes)}
                  onCommit={onHoursBlur}
                />
                {gameDurationMinutes != null && (
                  <button
                    type="button"
                    onClick={onFullTime}
                    disabled={
                      pending ||
                      p.played_minutes == null ||
                      p.played_minutes === gameDurationMinutes
                    }
                    className="h-11 shrink-0 rounded-xl bg-surface-secondary px-3 text-sm font-medium disabled:opacity-50"
                  >
                    Вся игра · {formatMinutesRu(gameDurationMinutes)}
                  </button>
                )}
              </div>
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
              <ToggleGroup
                type="single"
                className="mt-3"
                value={p.payment_method ?? ""}
                disabled={pending}
                onValueChange={(v) => onMethod(v ? (v as PaymentMethod) : null)}
              >
                {PAYMENT_METHODS.map((m) => (
                  <ToggleGroupItem key={m} value={m} className={pill}>
                    {PAYMENT_METHOD_LABEL_RU[m]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </Section>

            <button
              type="button"
              onClick={onRemove}
              className="mt-8 flex h-12 items-center justify-center gap-2 rounded-2xl bg-danger-soft text-[15px] font-semibold text-danger-soft-foreground"
            >
              <UserMinus className="size-4" />
              Убрать из игры
            </button>
          </div>
        )}
      </SheetContent>
    </Sheet>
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

function telegramHref(player: Player): string | null {
  if (player.telegram_url) return player.telegram_url;
  const h = player.telegram_username?.replace(/^@/, "");
  return h ? `https://t.me/${h}` : null;
}
