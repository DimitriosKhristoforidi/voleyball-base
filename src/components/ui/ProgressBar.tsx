import { cn } from "@/lib/utils";

interface ProgressBarProps {
  value: number;
  max: number;
  label: string;
  tone?: "money" | "accent";
  className?: string;
}

export function ProgressBar({ value, max, label, tone = "money", className }: ProgressBarProps) {
  const pct = max > 0 ? Math.min(100, Math.max(0, Math.round((value / max) * 100))) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn(
        "h-2 overflow-hidden rounded-full",
        tone === "money" ? "bg-money-track" : "bg-surface-secondary",
        className,
      )}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]",
          tone === "money" ? "bg-money" : "bg-accent",
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
