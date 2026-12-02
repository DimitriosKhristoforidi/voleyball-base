import { Plus, QrCode, Send } from "lucide-react";
import {
  ActionBar,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  IconButton,
} from "@/components/ui";

interface GameActionBarProps {
  reminderDisabled: boolean;
  reminderPending: boolean;
  onReminder: (withImage: boolean) => void;
  onAdd: () => void;
}

/** The game screen's sticky actions (replaces the tab bar there). */
export function GameActionBar({ reminderDisabled, reminderPending, onReminder, onAdd }: GameActionBarProps) {
  return (
    <ActionBar>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="lg" className="flex-1" disabled={reminderDisabled || reminderPending}>
            <Send />
            {reminderPending ? "Отправляем…" : "Напомнить в чат"}
          </Button>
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
      <IconButton label="Добавить игроков" size={52} onClick={onAdd}>
        <Plus />
      </IconButton>
    </ActionBar>
  );
}
