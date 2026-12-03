import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Volleyball } from "lucide-react";

/** Frame for public (no-login) pages: brand line + centred column. */
export function PublicShell({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-full bg-background px-4 pb-10 pt-6">
      <div className={wide ? "mx-auto w-full max-w-[720px]" : "mx-auto w-full max-w-lg"}>
        <Link to="/stats" className="mb-4 inline-flex items-center gap-2 text-[15px] font-semibold text-muted">
          <span className="flex size-8 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <Volleyball className="size-4" />
          </span>
          Волейбол · статистика
        </Link>
        {children}
      </div>
    </div>
  );
}
