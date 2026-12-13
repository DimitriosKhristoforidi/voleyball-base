import { Suspense } from "react";
import { Outlet, useMatch } from "react-router-dom";
import { SkeletonGroup, SkeletonList, SkeletonScreenHeader } from "@/components/ui";
import { cn } from "@/lib/utils";
import { BottomNav } from "./BottomNav";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";

export function AppLayout() {
  // The game screen has its own sticky action bar instead of the tab bar.
  const onGame = useMatch("/games/:id");
  const showBottomNav = !onGame;

  // min-h-full, not min-h-screen: in the installed iPhone app 100vh is taller
  // than the visible area, so even a short page scrolled.
  return (
    <div className="flex min-h-full bg-background">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header />
        <main
          className={cn(
            "min-w-0 flex-1 overflow-x-clip px-4 pt-4 sm:px-6 md:pb-8",
            showBottomNav ? "pb-24" : "pb-4",
          )}
        >
          {/* Page code loads lazily: keep the nav, show a neutral page skeleton. */}
          <Suspense
            fallback={
              <SkeletonGroup className="mx-auto w-full max-w-[720px]">
                <SkeletonScreenHeader />
                <SkeletonList rows={7} leading="avatar" />
              </SkeletonGroup>
            }
          >
            <Outlet />
          </Suspense>
        </main>
      </div>
      {showBottomNav && <BottomNav />}
    </div>
  );
}
