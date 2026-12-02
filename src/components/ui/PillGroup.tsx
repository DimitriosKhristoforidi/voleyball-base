import * as ToggleGroupPrimitive from "@radix-ui/react-toggle-group";
import { cn } from "@/lib/utils";

interface PillGroupProps<T extends string> {
  label: string;
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (value: T | null) => void;
  /** Tapping the selected pill clears the value. */
  allowEmpty?: boolean;
  disabled?: boolean;
  className?: string;
}

/** Single choice from a row of pills. */
export function PillGroup<T extends string>({
  label,
  value,
  options,
  onChange,
  allowEmpty,
  disabled,
  className,
}: PillGroupProps<T>) {
  return (
    <ToggleGroupPrimitive.Root
      type="single"
      aria-label={label}
      value={value ?? ""}
      disabled={disabled}
      onValueChange={(v) => {
        if (v) onChange(v as T);
        else if (allowEmpty) onChange(null);
      }}
      className={cn("flex flex-wrap gap-2", className)}
    >
      {options.map((o) => (
        <ToggleGroupPrimitive.Item
          key={o.value}
          value={o.value}
          className="inline-flex h-10 items-center justify-center rounded-full border border-border px-4 text-sm font-medium outline-none transition-[background-color,color,border-color,scale] duration-150 hover:bg-surface-secondary focus-visible:ring-2 focus-visible:ring-ring/40 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-50 data-[state=on]:border-accent data-[state=on]:bg-accent data-[state=on]:text-accent-foreground"
        >
          {o.label}
        </ToggleGroupPrimitive.Item>
      ))}
    </ToggleGroupPrimitive.Root>
  );
}
