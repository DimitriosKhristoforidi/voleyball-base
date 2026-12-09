import type { ReactNode } from "react";
import { Inbox, type LucideIcon } from "lucide-react";

interface EmptyStateProps {
  title: string;
  description?: string;
  action?: ReactNode;
  /** SVG icon from lucide-react (no emoji). */
  icon?: LucideIcon;
}

export function EmptyState({
  title,
  description,
  action,
  icon: Icon = Inbox,
}: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-surface px-6 py-10 text-center">
      <div className="mb-1 flex size-12 items-center justify-center rounded-full bg-accent-soft text-muted">
        <Icon className="size-6" aria-hidden />
      </div>
      <div className="text-base font-medium">{title}</div>
      {description && <div className="text-sm text-muted">{description}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
