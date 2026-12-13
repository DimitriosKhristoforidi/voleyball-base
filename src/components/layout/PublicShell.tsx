import type { ReactNode } from "react";

/** Public content column: the same width as the brand header in PublicLayout. */
export const PUBLIC_COLUMN = "mx-auto w-full max-w-lg";

/** Content column of a public page; the brand header and tabs come from PublicLayout. */
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <div className="px-4 pb-10 pt-4">
      <div className={PUBLIC_COLUMN}>{children}</div>
    </div>
  );
}
