import {
  House,
  MapPin,
  Users,
  Volleyball,
  type LucideIcon,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import { cn } from "@/lib/utils";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { to: "/", label: "Главная", icon: House },
  { to: "/games", label: "Игры", icon: Volleyball },
  { to: "/players", label: "Игроки", icon: Users },
  { to: "/venues", label: "Площадки", icon: MapPin },
];

/** Vertical nav for the desktop sidebar. */
export function NavLinks() {
  return (
    <nav className="flex flex-col gap-1">
      {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === "/"}
          className={({ isActive }) =>
            cn(
              "flex h-11 items-center gap-3 rounded-full px-4 text-[15px] font-medium transition-colors",
              isActive
                ? "bg-accent text-accent-foreground"
                : "text-muted hover:bg-surface-secondary hover:text-foreground",
            )
          }
        >
          <Icon className="size-5 shrink-0" />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
