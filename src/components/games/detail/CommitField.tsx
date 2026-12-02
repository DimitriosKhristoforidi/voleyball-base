import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

interface CommitFieldProps {
  id?: string;
  value: string;
  onCommit: (raw: string) => void;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
  step?: string;
  min?: string;
  suffix?: string;
  placeholder?: string;
}

/** Number input that commits on blur (keeps typing local until then). */
export function CommitField({
  id,
  value,
  onCommit,
  ariaLabel,
  className,
  disabled,
  step,
  min,
  suffix,
  placeholder,
}: CommitFieldProps) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setDraft(value);
  }, [value]);

  return (
    <div className={cn("relative", className)}>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        aria-label={ariaLabel}
        step={step}
        min={min}
        disabled={disabled}
        placeholder={placeholder}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={() => {
          focused.current = true;
        }}
        onBlur={() => {
          focused.current = false;
          if (draft !== value) onCommit(draft);
        }}
        className="h-11 w-full rounded-xl border border-input bg-background px-3 pr-12 text-base outline-none placeholder:text-muted focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 disabled:opacity-50"
      />
      {suffix && (
        <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted">
          {suffix}
        </span>
      )}
    </div>
  );
}
