import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One placeholder block. Size and shape come from className (h-4 w-32 rounded-full…). */
export function Skeleton({ className, inline }: { className?: string; inline?: boolean }) {
  // Inline: a span that can sit inside text (a header subtitle, a counter).
  if (inline) return <span aria-hidden className={cn("skeleton inline-block rounded-lg align-middle", className)} />;
  return <div aria-hidden className={cn("skeleton rounded-lg", className)} />;
}

/** Wraps a screen's skeleton: announced once as «Загрузка» to screen readers. */
export function SkeletonGroup({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div role="status" aria-label="Загрузка" aria-busy="true" className={className}>
      {children}
    </div>
  );
}

/** Big title + optional subtitle + round actions, same box as ScreenHeader. */
export function SkeletonScreenHeader({
  subtitle,
  actions = 0,
  back,
}: {
  subtitle?: boolean;
  actions?: number;
  /** ScreenHeader with «Назад»: a round button above the title. */
  back?: boolean;
}) {
  return (
    <div className="mb-4 pt-1">
      {back && <Skeleton className="mb-3 size-11 rounded-full" />}
      <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex h-[35px] items-center">
          <Skeleton className="h-7 w-40 rounded-xl" />
        </div>
        {subtitle && (
          <div className="mt-1 flex h-[22px] items-center">
            <Skeleton className="h-4 w-28" />
          </div>
        )}
      </div>
      {actions > 0 && (
        <div className="flex shrink-0 items-center gap-2">
          {Array.from({ length: actions }, (_, i) => (
            <Skeleton key={i} className="size-11 rounded-full" />
          ))}
        </div>
      )}
    </div>
    </div>
  );
}

/** Round back button row (+ optional round action on the right). */
export function SkeletonBackRow({ action }: { action?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <Skeleton className="size-11 rounded-full" />
      {action && <Skeleton className="size-11 rounded-full" />}
    </div>
  );
}

type Leading = "avatar" | "date" | "index" | "none";
type Trailing = "text" | "stack" | "round" | "buttons" | "switch" | "chevron" | "none";

/** Same box as ListRow: min-h-14, divider, leading + two text lines + trailing. */
export function SkeletonListRow({
  leading = "none",
  trailing = "none",
  subtitle = true,
  width = "w-40",
}: {
  leading?: Leading;
  trailing?: Trailing;
  subtitle?: boolean;
  /** Title width class, vary it between rows so the list looks natural. */
  width?: string;
}) {
  return (
    <div aria-hidden className="flex min-h-14 w-full items-center gap-3 border-b border-border/70 py-2 last:border-b-0">
      {leading === "avatar" && <Skeleton className="size-10 shrink-0 rounded-full" />}
      {leading === "date" && <Skeleton className="h-12 w-12 shrink-0 rounded-2xl" />}
      {leading === "index" && <Skeleton className="h-3 w-3 shrink-0 rounded" />}
      <span className="flex min-w-0 flex-1 flex-col gap-1.5 py-0.5">
        <Skeleton className={cn("h-4 max-w-full", width)} />
        {subtitle && <Skeleton className="h-3 w-24 max-w-full" />}
      </span>
      {trailing === "text" && <Skeleton className="h-3.5 w-16 shrink-0" />}
      {trailing === "stack" && (
        <span className="flex shrink-0 flex-col items-end gap-1.5">
          <Skeleton className="h-4 w-12" />
          <Skeleton className="h-3 w-16" />
        </span>
      )}
      {trailing === "switch" && <Skeleton className="h-6 w-11 shrink-0 rounded-full" />}
      {trailing === "chevron" && <Skeleton className="h-4 w-2.5 shrink-0 rounded" />}
      {trailing === "round" && <Skeleton className="size-11 shrink-0 rounded-full" />}
      {trailing === "buttons" && (
        <span className="flex shrink-0 gap-3">
          <Skeleton className="size-11 rounded-full" />
          <Skeleton className="size-11 rounded-full" />
        </span>
      )}
    </div>
  );
}

const ROW_WIDTHS = ["w-44", "w-36", "w-52", "w-32", "w-40", "w-48", "w-28", "w-44"];

/** n list rows with varied title widths. */
export function SkeletonList({
  rows = 6,
  ...row
}: { rows?: number } & Omit<Parameters<typeof SkeletonListRow>[0], "width">) {
  return (
    <div>
      {Array.from({ length: rows }, (_, i) => (
        <SkeletonListRow key={i} width={ROW_WIDTHS[i % ROW_WIDTHS.length]} {...row} />
      ))}
    </div>
  );
}
