import { Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDecimal } from "@/lib/number";

interface RatingProps {
  /** Accessible name of the group; each button is "<label>: n". */
  label: string;
  /** Visible text above the row; defaults to `label`. */
  caption?: string;
  value: number | null;
  /** Omit for a read-only display (star + value with one decimal). */
  onChange?: (value: number) => void;
  max?: number;
}

/** Score picker 1..max (a full-width row of numbers), or a compact read-only value. */
export function Rating({ label, caption, value, onChange, max = 10 }: RatingProps) {
  if (!onChange) {
    return (
      <span className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums" aria-label={`${label}: ${value != null ? formatDecimal(value) : "нет"}`}>
        <Star className="size-3.5 fill-money text-money" />
        {value != null ? formatDecimal(value) : "—"}
      </span>
    );
  }
  return (
    <div className="flex w-full flex-col gap-1.5">
      <span className="text-[15px]">{caption ?? label}</span>
      <div className="grid w-full grid-cols-5 gap-1 min-[360px]:flex" role="group" aria-label={label}>
        {Array.from({ length: max }, (_, i) => {
          const n = i + 1;
          const selected = value === n;
          return (
            <button
              key={n}
              type="button"
              aria-label={`${label}: ${n}`}
              aria-pressed={selected}
              onClick={() => onChange(n)}
              className={cn(
                "flex h-11 min-w-0 flex-1 items-center justify-center rounded-xl text-[15px] font-semibold tabular-nums transition-[background-color,color,scale] duration-150 active:scale-90",
                selected ? "bg-accent text-accent-foreground" : "bg-surface-secondary text-muted hover:text-foreground",
              )}
            >
              {n}
            </button>
          );
        })}
      </div>
    </div>
  );
}
