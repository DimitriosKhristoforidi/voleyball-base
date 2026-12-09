import { NavLink } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useNavItems } from "./navItems";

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
