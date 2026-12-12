import type { ReactNode } from "react";

/** Content column of a public page; the brand header and tabs come from PublicLayout. */
export function PublicShell({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="px-4 pb-10 pt-4">
      <div className={wide ? "mx-auto w-full max-w-[720px]" : "mx-auto w-full max-w-lg"}>{children}</div>
    </div>
  );
}
