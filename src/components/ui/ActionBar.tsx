import type { ReactNode } from "react";

/** Sticky bottom bar for a screen's main actions (sits above the safe area). */
export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-30 -mx-4 mt-4 border-t border-border bg-background/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:-mx-6 sm:px-6">
      <div className="flex gap-2.5">{children}</div>
    </div>
  );
}
