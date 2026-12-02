import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
  /** Accessible name and tooltip. */
  label: string;
  variant?: "secondary" | "primary" | "ghost";
  size?: 44 | 52;
}

const VARIANT = {
  secondary: "bg-surface-secondary text-foreground hover:bg-border",
  primary: "bg-accent text-accent-foreground hover:opacity-90",
  ghost: "text-muted hover:bg-surface-secondary hover:text-foreground",
} as const;

/** Round icon-only button (44px by default). */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ label, variant = "secondary", size = 44, className, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full transition-[background-color,color,opacity,scale] duration-150 active:scale-[0.94] disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-5",
        size === 52 ? "size-[52px] rounded-2xl" : "size-11",
        VARIANT[variant],
        className,
      )}
      {...props}
    />
  ),
);
IconButton.displayName = "IconButton";
