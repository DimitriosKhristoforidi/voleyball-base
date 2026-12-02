import { forwardRef, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  variant?: "primary" | "secondary";
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, variant, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        data-variant={variant}
        className={cn(
          "flex min-h-24 w-full rounded-2xl border border-transparent bg-surface-secondary px-4 py-3 text-base transition-[color,box-shadow] outline-none",
          "placeholder:text-muted",
          "focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40",
          "disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
        {...props}
      />
    );
  },
);
Textarea.displayName = "Textarea";

/** Alias kept for HeroUI import compatibility. */
export const TextArea = Textarea;
