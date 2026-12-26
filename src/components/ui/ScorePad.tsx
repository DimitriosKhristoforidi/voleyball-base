import { useId, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { classifyGesture } from "@/lib/scoreboard";
import { cn } from "@/lib/utils";

interface ScorePadProps {
  label: string;
  value: number;
  /** Background of the half, e.g. a team colour class. */
  colorClass: string;
  /** +1 on a tap or a swipe up, −1 on a swipe down. */
  onPoint: (delta: 1 | -1) => void;
  disabled?: boolean;
  className?: string;
}

/** One half of a scoreboard: a big number you tap or swipe. */
export function ScorePad({ label, value, colorClass, onPoint, disabled, className }: ScorePadProps) {
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const hintId = useId();

  function point(delta: 1 | -1) {
    if (disabled) return;
    try {
      navigator.vibrate?.(15);
    } catch {
      // Not every browser lets a page vibrate.
    }
    onPoint(delta);
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  }

  function onPointerUp(e: PointerEvent<HTMLDivElement>) {
    const s = start.current;
    start.current = null;
    if (!s || s.id !== e.pointerId) return;
    const g = classifyGesture(e.clientX - s.x, e.clientY - s.y);
    if (g === "tap" || g === "up") point(1);
    else if (g === "down") point(-1);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      point(1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      point(-1);
    }
  }

  return (
    <>
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label={`${label}: ${value}, плюс очко`}
      aria-describedby={hintId}
      aria-keyshortcuts="ArrowUp ArrowDown"
      aria-disabled={disabled || undefined}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => (start.current = null)}
      onKeyDown={onKeyDown}
      className={cn(
        "@container-[size] relative flex min-h-0 min-w-0 flex-1 touch-none select-none flex-col items-center justify-center overflow-hidden text-white outline-none focus-visible:ring-4 focus-visible:ring-white/60 focus-visible:ring-inset",
        colorClass,
        disabled && "opacity-60",
        className,
      )}
    >
      <span className="absolute top-3 max-w-[90%] truncate text-xl font-bold">{label}</span>
      <span key={value} className="anim-pop-in text-[min(78cqh,64cqw)] leading-[0.8] font-extrabold tracking-[-0.04em] tabular-nums">
        {value}
      </span>
    </div>
    <span id={hintId} className="sr-only">
      Стрелка вниз или свайп вниз — минус очко
    </span>
    {/* Outside the button: a role="button" hides its children from screen readers. */}
    <span role="status" aria-live="polite" className="sr-only">
      {`${label}: ${value}`}
    </span>
    </>
  );
}
