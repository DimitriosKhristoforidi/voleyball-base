import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

interface ListRowProps {
  to?: string;
  onClick?: () => void;
  leading?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
  muted?: boolean;
}

/** One row of a tap-list: whole row is the link/button target. */
export function ListRow({ to, onClick, leading, title, subtitle, trailing, muted }: ListRowProps) {
  const body = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-medium">{title}</span>
        {subtitle && (
          <span className="block truncate text-[13px] text-muted">{subtitle}</span>
        )}
      </span>
      {trailing && <span className="shrink-0 text-right">{trailing}</span>}
    </>
  );
  const cls = cn(
    "flex min-h-14 w-full items-center gap-3 border-b border-border/70 py-2 text-left transition-colors last:border-b-0 hover:bg-surface-secondary/60",
    muted && "opacity-55",
  );
  if (to) {
    return (
      <Link to={to} className={cls}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cls}>
        {body}
      </button>
    );
  }
  return <div className={cls}>{body}</div>;
}

/** Round initials avatar used in lists. */
export function Avatar({ text, className }: { text: string; className?: string }) {
  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-full bg-surface-secondary text-sm font-semibold text-foreground/80",
        className,
      )}
    >
      {text}
    </span>
  );
}

/** Small section heading for list screens. */
export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-1 mt-7 flex items-center justify-between">
      <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">{children}</h2>
      {action}
    </div>
  );
}
