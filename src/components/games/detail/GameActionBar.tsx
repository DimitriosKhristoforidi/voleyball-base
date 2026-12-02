import { Plus, QrCode, Send } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface GameActionBarProps {
  reminderDisabled: boolean;
  reminderPending: boolean;
  onReminder: (withImage: boolean) => void;
  onAdd: () => void;
}

/** Sticky bottom actions of the game screen (replaces the tab bar there). */
export function GameActionBar({
  reminderDisabled,
  reminderPending,
  onReminder,
  onAdd,
}: GameActionBarProps) {
  return (
    <div className="sticky bottom-0 z-30 -mx-4 mt-4 border-t border-border bg-background/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:-mx-6 sm:px-6">
      <div className="flex gap-2.5">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              disabled={reminderDisabled || reminderPending}
              className="flex h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-accent text-base font-semibold text-accent-foreground transition-opacity disabled:opacity-50"
            >
              <Send className="size-[18px]" />
              {reminderPending ? "Отправляем…" : "Напомнить в чат"}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top" className="w-56">
            <DropdownMenuItem onSelect={() => onReminder(false)}>
              <Send />
              Без QR
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onReminder(true)}>
              <QrCode />С QR для оплаты
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <button
          type="button"
          onClick={onAdd}
          aria-label="Добавить игроков"
          title="Добавить игроков"
          className="flex size-[52px] shrink-0 items-center justify-center rounded-2xl bg-surface-secondary text-foreground transition-colors hover:bg-border"
        >
          <Plus className="size-[22px]" />
        </button>
      </div>
    </div>
  );
}
