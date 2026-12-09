import { ClipboardList, House, MapPin, Users, Volleyball, type LucideIcon } from "lucide-react";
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
