import { useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "./sheet";
import { Pill } from "./Pill";
import { IconButton } from "./IconButton";
import { formatDateHeadingRu, todayInBishkek } from "@/lib/date";
import {
  MONTHS_GEN,
  WEEKDAYS_MON_FIRST,
  fromIso,
  monthGrid,
  monthTitle,
  shiftMonth,
  stripDays,
} from "@/lib/dateField";
import { cn } from "@/lib/utils";

interface DateFieldProps {
  label: string;
  /** "YYYY-MM-DD" or "". */
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  placeholder?: string;
}

/** Date picker: a strip of the next 14 days plus a month calendar. */
export function DateField({ label, value, onChange, required, placeholder = "Выберите дату" }: DateFieldProps) {
  const today = todayInBishkek();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState({ year: 0, month0: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);

  function openPicker() {
    const d = fromIso(value) ?? fromIso(today)!;
    setView({ year: d.getFullYear(), month0: d.getMonth() });
    setOpen(true);
  }

  function pick(iso: string) {
    onChange(iso);
    setOpen(false);
  }

  const shown = value ? formatDateHeadingRu(value) : "";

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
        aria-label={`${label}: ${shown || "не задано"}`}
        className="flex h-12 w-full items-center justify-between rounded-2xl bg-surface-secondary px-4 text-left text-base outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring/30"
      >
        <span className={cn(!shown && "text-muted")}>{shown || placeholder}</span>
        <CalendarDays className="size-[18px] text-muted" />
      </button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="auto"
          aria-describedby={undefined}
          className="md:w-[400px]"
          onCloseAutoFocus={(e) => {
            // No SheetTrigger here (controlled open), so return focus by hand.
            e.preventDefault();
            triggerRef.current?.focus();
          }}
        >
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-5 pt-5">
            <SheetTitle className="px-5 pr-16 text-lg font-bold">{label}</SheetTitle>

            <div className="mt-4 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]">
              {stripDays(today).map((d) => (
                <Pill key={d.iso} variant="filter" size="sm" active={d.iso === value} onClick={() => pick(d.iso)}>
                  {d.label}
                </Pill>
              ))}
            </div>

            <div className="mt-5 px-5">
              <div className="flex items-center justify-between">
                <IconButton label="Предыдущий месяц" variant="ghost" onClick={() => setView(shiftMonth(view.year, view.month0, -1))}>
                  <ChevronLeft />
                </IconButton>
                <div className="text-base font-semibold">{monthTitle(view.year, view.month0)}</div>
                <IconButton label="Следующий месяц" variant="ghost" onClick={() => setView(shiftMonth(view.year, view.month0, 1))}>
                  <ChevronRight />
                </IconButton>
              </div>
              <div className="mt-2 grid grid-cols-7 text-center text-xs font-medium text-muted">
                {WEEKDAYS_MON_FIRST.map((d) => (
                  <div key={d} className="py-1">
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-y-1">
                {monthGrid(view.year, view.month0).map((c) => {
                  const d = fromIso(c.iso)!;
                  const selected = c.iso === value;
                  return (
                    <button
                      key={c.iso}
                      type="button"
                      aria-label={`${d.getDate()} ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}`}
                      aria-pressed={selected}
                      onClick={() => pick(c.iso)}
                      className={cn(
                        "mx-auto flex size-11 items-center justify-center rounded-full text-[15px] tabular-nums transition-[background-color,color,scale] duration-150 active:scale-90",
                        !c.inMonth && "text-muted/50",
                        selected
                          ? "bg-accent font-semibold text-accent-foreground"
                          : c.iso === today
                            ? "font-semibold ring-[1.5px] ring-inset ring-foreground"
                            : "hover:bg-surface-secondary",
                      )}
                    >
                      {d.getDate()}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
