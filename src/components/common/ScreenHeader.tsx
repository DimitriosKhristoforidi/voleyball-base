import type { ReactNode } from "react";

interface ScreenHeaderProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}

/** Big left-aligned title of a list screen with optional round actions. */
export function ScreenHeader({ title, subtitle, actions }: ScreenHeaderProps) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3 pt-1">
      <div className="min-w-0">
        <h1 className="text-[28px] font-bold leading-tight tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-[15px] text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

/** 44px round icon button used in screen headers. */
export function RoundButton({
  label,
  onClick,
  children,
  primary,
}: {
  label: string;
  onClick?: () => void;
  children: ReactNode;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={
        primary
          ? "flex size-11 items-center justify-center rounded-full bg-accent text-accent-foreground"
          : "flex size-11 items-center justify-center rounded-full bg-surface-secondary text-foreground transition-colors hover:bg-border"
      }
    >
      {children}
    </button>
  );
}
