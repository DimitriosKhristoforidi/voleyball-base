import { Link, useLocation } from "react-router-dom";
import { PUBLIC_TABS, type PublicTab } from "./publicTabs";
import { cn } from "@/lib/utils";

/** Which tab a public address belongs to: a game page lives under «Игры». */
function tabOf(pathname: string): PublicTab["to"] | null {
  if (pathname === "/g" || pathname.startsWith("/games/")) return "/g";
  if (pathname === "/stats" || pathname.startsWith("/stats/")) return "/stats";
  if (pathname === "/me") return "/me";
  return null;
}

/** The same three tabs in the header, on a computer only. */
export function PublicTopTabs() {
  const active = tabOf(useLocation().pathname);
  return (
    <nav aria-label="Разделы" className="hidden items-center gap-1 md:flex">
      {PUBLIC_TABS.map(({ to, label }) => (
        <Link
          key={to}
          to={to}
          aria-current={active === to ? "page" : undefined}
          className={cn(
            "inline-flex min-h-9 items-center rounded-full px-4 text-sm font-semibold transition-colors",
            active === to ? "bg-accent text-accent-foreground" : "text-muted hover:text-foreground",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

/** Bottom tabs of the players' app, on a phone. */
export function PublicTabs() {
  const active = tabOf(useLocation().pathname);
  return (
    <nav
      aria-label="Разделы"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <div className="mx-auto grid max-w-md grid-cols-3">
        {PUBLIC_TABS.map(({ to, label, icon: Icon }) => {
          const isActive = active === to;
          return (
            <Link
              key={to}
              to={to}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                isActive ? "text-foreground" : "text-muted",
              )}
            >
              <span
                className={cn(
                  "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
                  isActive && "bg-accent text-accent-foreground",
                )}
              >
                <Icon className="size-[18px]" />
              </span>
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
