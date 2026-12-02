import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const TONE = {
  danger: "bg-danger-soft text-danger-soft-foreground",
  success: "bg-success-soft text-success-soft-foreground",
  info: "bg-surface-secondary text-foreground",
} as const;

/** Inline message block: errors, confirmations, notes. */
export function Banner({
  tone,
  children,
  className,
}: {
  tone: keyof typeof TONE;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn("anim-pop-in rounded-2xl px-4 py-3 text-sm", TONE[tone], className)}
    >
      {children}
    </div>
  );
}
