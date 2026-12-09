import { NavLink } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useNavItems } from "./navItems";

/** Fixed bottom tab bar for phones (hidden from md up). */
export function BottomNav() {
  const items = useNavItems();
  return (
    <nav
      aria-label="Разделы"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <div className={cn("mx-auto grid max-w-md", items.length > 4 ? "grid-cols-5" : "grid-cols-4")}>
        {items.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === "/"}
            className={({ isActive }) =>
              cn(
                "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                isActive ? "text-foreground" : "text-muted",
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={cn(
                    "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
                    isActive && "bg-accent text-accent-foreground",
                  )}
                >
                  <Icon className="size-[18px]" />
                </span>
                {label}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
