import {
  ClipboardList,
  House,
  MapPin,
  Users,
  Volleyball,
  type LucideIcon,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useRatingAccess } from "@/lib/useRatingAccess";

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

const RATINGS_ITEM: NavItem = { to: "/ratings", label: "Оценки", icon: ClipboardList };

/** Nav items for the signed-in admin: «Оценки» only with rating-log access. */
export function useNavItems(): NavItem[] {
  const access = useRatingAccess();
  return access?.can_view ? [...NAV_ITEMS, RATINGS_ITEM] : NAV_ITEMS;
}

/** Vertical nav for the desktop sidebar. */
export function NavLinks() {
  const items = useNavItems();
  return (
    <nav className="flex flex-col gap-1">
      {items.map(({ to, label, icon: Icon }) => (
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
