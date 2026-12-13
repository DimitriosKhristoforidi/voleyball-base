import { Suspense } from "react";
import { Link, Outlet } from "react-router-dom";
import { Volleyball } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { RouteFallback } from "@/components/skeletons/RouteFallback";
import { PublicTabs, PublicTopTabs } from "./PublicTabs";
import { PUBLIC_COLUMN } from "./PublicShell";

/** The players' app: brand header, the page, tabs «Игры · Статистика · Я» (bottom on a phone, in the header on a computer). */
export function PublicLayout() {
  const { session, loading } = useAuth();
  return (
    <div className="min-h-full bg-background pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
      <div className="px-4 pt-4 md:px-6">
        <header className={`${PUBLIC_COLUMN} flex items-center justify-between`}>
          <Link to="/g" className="inline-flex items-center gap-2 text-[15px] font-semibold text-muted">
            <span className="flex size-8 items-center justify-center rounded-full bg-accent text-accent-foreground">
              <Volleyball className="size-4" />
            </span>
            Волейбол
          </Link>
          <PublicTopTabs />
          {/* Nothing while sign-in is checked, so an admin doesn't see «Вход» flash. */}
          {loading ? null : session ? (
            <Link to="/" className="-mr-3 inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-muted hover:text-foreground">
              Админка
            </Link>
          ) : (
            <Link to="/login" className="-mr-3 inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-muted hover:text-foreground">
              Вход
            </Link>
          )}
        </header>
      </div>
      {/* A page still loading keeps the header and tabs (no jump from the root fallback). */}
      <Suspense
        fallback={
          <div className="px-4 pt-4 md:px-6">
            <RouteFallback className={PUBLIC_COLUMN} rows={6} />
          </div>
        }
      >
        <Outlet />
      </Suspense>
      <PublicTabs />
    </div>
  );
}
