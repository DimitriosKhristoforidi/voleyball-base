import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  /** HeroUI-compatible visual variant (kept for API parity). */
  variant?: "primary" | "secondary";
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, variant, type = "text", ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        data-variant={variant}
        className={cn(
          "flex h-12 w-full rounded-2xl border border-transparent bg-surface-secondary px-4 py-2 text-base transition-[color,box-shadow] outline-none",
          "placeholder:text-muted",
          "focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40",
          "disabled:cursor-not-allowed disabled:opacity-50",
          "file:border-0 file:bg-transparent file:text-sm file:font-medium",
          className,
        )}
        {...props}
      />
    );
  },
);
Input.displayName = "Input";
