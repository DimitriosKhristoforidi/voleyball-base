import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Two or more actions in a card or sheet: one under another, each the full
 * width. Use instead of a wrapping row of buttons (a half-wrapped row looks broken).
 */
export function ButtonStack({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex flex-col gap-2 [&>*]:w-full", className)}>{children}</div>;
}
