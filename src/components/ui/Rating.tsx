import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

interface RatingProps {
  label: string;
  value: number | null;
  /** Omit for a read-only display. Clicking the current value clears it. */
  onChange?: (value: number | null) => void;
  max?: number;
  /** Adds a "0" button before the stars. */
  allowZero?: boolean;
}

export function Rating({ label, value, onChange, max = 5, allowZero }: RatingProps) {
  if (!onChange) {
    return (
      <span className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums" aria-label={`${label}: ${value ?? "нет"}`}>
        <Star className="size-3.5 fill-money text-money" />
        {value != null ? value.toFixed(1) : "—"}
      </span>
    );
  }
  const from = allowZero ? 0 : 1;
  return (
    <div className="flex shrink-0 items-center gap-1" role="group" aria-label={label}>
      {Array.from({ length: max - from + 1 }, (_, i) => {
        const n = i + from;
        const filled = n === 0 ? value === 0 : value != null && value > 0 && n <= value;
        return (
          <button
            key={n}
            type="button"
            aria-label={`${label}: ${n}`}
            aria-pressed={value === n}
            onClick={() => onChange(value === n ? null : n)}
            className={cn(
              "flex size-9 items-center justify-center rounded-full text-sm font-semibold transition-[background-color,color,scale] duration-150 active:scale-90",
              filled ? "bg-accent text-accent-foreground" : "bg-surface-secondary text-muted hover:text-foreground",
            )}
          >
            {n}
          </button>
        );
      })}
    </div>
  );
}
