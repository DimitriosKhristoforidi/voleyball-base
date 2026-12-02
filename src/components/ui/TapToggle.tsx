import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface TapToggleProps {
  label: string;
  pressed: boolean;
  tone: "accent" | "money";
  onToggle: () => void;
  disabled?: boolean;
  children: ReactNode;
}

/** 44px round on/off button — the one-tap "came" / "paid" control. */
export function TapToggle({ label, pressed, tone, onToggle, disabled, children }: TapToggleProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onToggle}
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-full border-[1.5px] transition-[background-color,border-color,color,scale] duration-150 active:scale-[0.9] disabled:opacity-50 [&_svg]:size-5",
        !pressed && "border-border bg-background text-muted/60 hover:text-foreground",
        pressed && tone === "accent" && "border-accent bg-accent text-accent-foreground",
        pressed && tone === "money" && "border-money bg-money text-money-foreground",
      )}
    >
      {children}
    </button>
  );
}
