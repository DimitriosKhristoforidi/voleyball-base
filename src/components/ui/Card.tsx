import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const TONE = {
  muted: "bg-surface-secondary",
  money: "bg-money-soft text-money-soft-foreground",
  inverted: "bg-accent text-accent-foreground",
} as const;

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  tone?: keyof typeof TONE;
}

/** Rounded surface block (20px radius, 16px padding). */
export function Card({ tone = "muted", className, ...props }: CardProps) {
  return <div className={cn("rounded-[20px] p-4", TONE[tone], className)} {...props} />;
}
