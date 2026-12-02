import { cn } from "@/lib/utils";

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  className?: string;
}

/** Tab switcher with a sliding thumb. */
export function Segmented<T extends string>({ label, value, options, onChange, className }: SegmentedProps<T>) {
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn("relative grid rounded-full bg-surface-secondary p-1", className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      <span
        aria-hidden
        className="absolute inset-y-1 left-1 rounded-full bg-background shadow-sm transition-[translate] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] dark:bg-neutral-700"
        style={{
          width: `calc((100% - 0.5rem) / ${options.length})`,
          translate: `${index * 100}% 0`,
        }}
      />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "relative h-10 rounded-full text-sm font-semibold transition-colors duration-200",
            o.value === value ? "text-foreground" : "text-muted",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
