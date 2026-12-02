import { useEffect, useRef, useState, type KeyboardEvent, type MutableRefObject } from "react";
import { Clock } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "./sheet";
import { Pill } from "./Pill";
import { Button } from "./button";
import { QUICK_TIMES, hourOptions, minuteOptions, normalizeTime } from "@/lib/timeField";
import { cn } from "@/lib/utils";

interface TimeFieldProps {
  label: string;
  /** "HH:MM" or "" when empty. */
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  placeholder?: string;
}

/**
 * Time picker: quick-pick pills for usual start times plus an hour/minute
 * wheel (15-minute grid). An off-grid stored value (e.g. 20:10) is shown as
 * is and kept unless the user picks something else.
 */
export function TimeField({ label, value, onChange, required, placeholder = "—:—" }: TimeFieldProps) {
  const current = normalizeTime(value);
  const [open, setOpen] = useState(false);
  const [hh, setHh] = useState("20");
  const [mm, setMm] = useState("00");
  const triggerRef = useRef<HTMLButtonElement>(null);
  // Each wheel registers a flush that returns its centred row immediately,
  // so «Готово» right after a flick saves what the user sees.
  const hourFlush = useRef<() => string>(() => hh);
  const minuteFlush = useRef<() => string>(() => mm);

  function openPicker() {
    const v = current || "20:00";
    setHh(v.slice(0, 2));
    setMm(v.slice(3));
    setOpen(true);
  }

  function commit(v: string) {
    onChange(v);
    setOpen(false);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">
        {label}
        {required && <span className="ml-0.5 text-danger">*</span>}
      </span>
      <button
        ref={triggerRef}
        type="button"
        onClick={openPicker}
        aria-label={`${label}: ${current || "не задано"}`}
        className="flex h-12 w-full items-center justify-between rounded-2xl bg-surface-secondary px-4 text-left text-base outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring/30"
      >
        <span className={cn("tabular-nums", !current && "text-muted")}>{current || placeholder}</span>
        <Clock className="size-[18px] text-muted" />
      </button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="auto"
          aria-describedby={undefined}
          className="md:w-[380px]"
          onCloseAutoFocus={(e) => {
            // No SheetTrigger here (controlled open), so return focus by hand.
            e.preventDefault();
            triggerRef.current?.focus();
          }}
        >
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pb-5 pt-5">
            <SheetTitle className="pr-12 text-lg font-bold">{label}</SheetTitle>
            <div className="mt-4 flex flex-wrap gap-2">
              {QUICK_TIMES.map((t) => (
                <Pill key={t} variant="filter" size="sm" active={t === current} onClick={() => commit(t)}>
                  {t}
                </Pill>
              ))}
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              <Wheel label="Часы" unit="ч" options={hourOptions()} value={hh} onChange={setHh} flushRef={hourFlush} />
              <Wheel
                label="Минуты"
                unit="мин"
                options={minuteOptions(`${hh}:${mm}`)}
                value={mm}
                onChange={setMm}
                flushRef={minuteFlush}
              />
            </div>
            <div className="mt-5 flex gap-2">
              {!required && (
                <Button variant="secondary" size="lg" className="flex-1" onClick={() => commit("")}>
                  Очистить
                </Button>
              )}
              <Button size="lg" className="flex-1" onClick={() => commit(`${hourFlush.current()}:${minuteFlush.current()}`)}>
                Готово
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

const ROW = 44;

function Wheel({
  label,
  unit,
  options,
  value,
  onChange,
  flushRef,
}: {
  label: string;
  unit: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
  flushRef: MutableRefObject<() => string>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const settle = useRef<number | undefined>(undefined);
  const scrolling = useRef(false);

  function centred(): string {
    const el = ref.current;
    if (!el) return value;
    return options[Math.min(options.length - 1, Math.max(0, Math.round(el.scrollTop / ROW)))];
  }

  // A scroll still settling means the centred row is the user's choice.
  flushRef.current = () => {
    if (!scrolling.current) return value;
    window.clearTimeout(settle.current);
    scrolling.current = false;
    return centred();
  };

  // Scrolling the wheel selects the row that settles in the middle.
  function onScroll() {
    scrolling.current = true;
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      scrolling.current = false;
      const v = centred();
      if (v !== value) onChange(v);
    }, 140);
  }

  // Keep the selected row centred (on open and after keyboard moves).
  useEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>(`[data-value="${value}"]`);
    // Instant (not smooth): no motion to disable, and no in-flight scroll
    // position for «Готово» to misread.
    el?.scrollIntoView?.({ block: "center" });
  }, [value]);

  function onKey(e: KeyboardEvent) {
    const i = options.indexOf(value);
    if (e.key === "ArrowDown" && i < options.length - 1) onChange(options[i + 1]);
    else if (e.key === "ArrowUp" && i > 0) onChange(options[i - 1]);
    else return;
    e.preventDefault();
  }

  return (
    <div className="relative">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 rounded-xl bg-surface-secondary"
        style={{ height: ROW }}
      />
      <div
        ref={ref}
        role="listbox"
        aria-label={label}
        tabIndex={0}
        onKeyDown={onKey}
        onScroll={onScroll}
        className="relative h-[220px] snap-y snap-mandatory overflow-y-auto rounded-xl outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-ring/30"
        style={{ paddingBlock: (220 - ROW) / 2 }}
      >
        {options.map((o) => (
          <button
            key={o}
            type="button"
            role="option"
            aria-selected={o === value}
            aria-label={`${o} ${unit}`}
            data-value={o}
            tabIndex={-1}
            onClick={() => onChange(o)}
            className={cn(
              "flex w-full snap-center items-center justify-center text-xl tabular-nums transition-[color,scale] duration-150",
              o === value ? "scale-110 font-bold text-foreground" : "text-muted",
            )}
            style={{ height: ROW }}
          >
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}
