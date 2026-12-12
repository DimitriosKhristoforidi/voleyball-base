import { CalendarDays, ChartColumn, UserRound, type LucideIcon } from "lucide-react";

export interface PublicTab {
  to: "/g" | "/stats" | "/me";
  label: "Игры" | "Статистика" | "Я";
  icon: LucideIcon;
}

export const PUBLIC_TABS: PublicTab[] = [
  { to: "/g", label: "Игры", icon: CalendarDays },
  { to: "/stats", label: "Статистика", icon: ChartColumn },
  { to: "/me", label: "Я", icon: UserRound },
];
