import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Public header column: a phone column, wide on a computer. */
export const PUBLIC_COLUMN = "mx-auto w-full max-w-lg md:max-w-5xl";

const WIDTH = {
  /** Two columns on a computer (games, a game, a player). */
  wide: PUBLIC_COLUMN,
  /** One list that reads best not too wide (all players). */
  medium: "mx-auto w-full max-w-lg md:max-w-3xl",
} as const;

/** Content column of a public page; the brand header and tabs come from PublicLayout. */
export function PublicShell({ children, width = "wide" }: { children: ReactNode; width?: keyof typeof WIDTH }) {
  return (
    <div className="px-4 pb-10 pt-4 md:px-6">
      <div className={cn(WIDTH[width])}>{children}</div>
    </div>
  );
}
