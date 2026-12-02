import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface PillProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** filter: on/off chip; primary/secondary: rounded action. */
  variant?: "filter" | "primary" | "secondary";
  active?: boolean;
  size?: "sm" | "md";
}

/** Rounded pill: filter chips and compact actions. */
export const Pill = forwardRef<HTMLButtonElement, PillProps>(
  ({ variant = "secondary", active, size = "md", className, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-pressed={variant === "filter" ? !!active : undefined}
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-semibold transition-[background-color,color,border-color,opacity,scale] duration-150 active:scale-[0.96] disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4",
        size === "sm" ? "h-9 px-3.5 text-sm" : "h-11 px-4 text-sm",
        variant === "filter" &&
          (active
            ? "bg-accent font-medium text-accent-foreground"
            : "border border-border font-medium text-foreground/80 hover:bg-surface-secondary"),
        variant === "primary" && "bg-accent text-accent-foreground",
        variant === "secondary" && "bg-surface-secondary text-foreground hover:bg-border",
        className,
      )}
      {...props}
    />
  ),
);
Pill.displayName = "Pill";
