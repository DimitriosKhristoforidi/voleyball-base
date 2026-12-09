import { ClipboardList, Ellipsis, HandCoins, Link2, Pencil, QrCode, Send, Star, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  IconButton,
} from "@/components/ui";
import { formatMinutesRu } from "@/lib/date";
import { formatMoney } from "@/lib/roster";
import type { CostBreakdown } from "@/lib/payments";
import type { GameDetail } from "@/types/domain";

interface GameMenuProps {
  game: GameDetail;
  breakdown: CostBreakdown;
  onEdit: () => void;
  onReminder: (withImage: boolean) => void;
  onCopyLink: () => void;
  onDelete: () => void;
  disabled: boolean;
  /** null = rating invite available; otherwise why it is not. */
  ratingBlockedReason: string | null;
  onRatingInvite: () => void;
  onDebts: () => void;
  onCopyRateLink: () => void;
  /** Set only for admins with rating-log access. */
  onOpenRatingLog?: () => void;
}

export function GameMenu({
  game,
  breakdown,
  onEdit,
  onReminder,
  onCopyLink,
  onDelete,
  disabled,
  ratingBlockedReason,
  onRatingInvite,
  onDebts,
  onCopyRateLink,
  onOpenRatingLog,
}: GameMenuProps) {
  const currency = game.venue?.currency ?? "KGS";
  const info: [string, string][] = [
    ["Длительность", formatMinutesRu(breakdown.game_duration_minutes)],
    ["Игровое время", formatMinutesRu(breakdown.total_billable_minutes)],
    [
      "Стоимость",
      breakdown.total_cost != null
        ? formatMoney(breakdown.total_cost, currency) +
          (game.cost_source === "venue_auto" ? " (авто)" : "")
        : "не задана",
    ],
  ];
  if (game.telegram_reminder_sent_at) {
    info.push([
      "Напоминание",
      new Date(game.telegram_reminder_sent_at).toLocaleString("ru-RU", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }),
    ]);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label="Ещё">
          <Ellipsis />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem onSelect={onEdit}>
          <Pencil />
          Изменить игру
        </DropdownMenuItem>
        <DropdownMenuItem disabled={disabled} onSelect={() => onReminder(false)}>
          <Send />
          Напоминание без QR
        </DropdownMenuItem>
        <DropdownMenuItem disabled={disabled} onSelect={() => onReminder(true)}>
          <QrCode />
          Напоминание с QR
        </DropdownMenuItem>
        <DropdownMenuItem disabled={disabled} onSelect={onDebts}>
          <HandCoins />
          Напомнить об оплате
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onCopyLink}>
          <Link2 />
          Ссылка для игроков
        </DropdownMenuItem>
        <DropdownMenuItem disabled={ratingBlockedReason != null} onSelect={onRatingInvite}>
          <Star />
          <span className="flex flex-col">
            Позвать оценить
            {ratingBlockedReason && <span className="text-xs text-muted">{ratingBlockedReason}</span>}
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onCopyRateLink}>
          <Link2 />
          Ссылка на оценку
        </DropdownMenuItem>
        {onOpenRatingLog && (
          <DropdownMenuItem onSelect={onOpenRatingLog}>
            <ClipboardList />
            Кто как оценил
          </DropdownMenuItem>
        )}
        <DropdownMenuItem
          onSelect={onDelete}
          className="text-danger-soft-foreground focus:text-danger-soft-foreground"
        >
          <Trash2 />
          Удалить игру
        </DropdownMenuItem>
        <div className="mt-1 border-t border-border px-2 pb-1 pt-2">
          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
            Об игре
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[13px]">
            {info.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd className="text-right">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
