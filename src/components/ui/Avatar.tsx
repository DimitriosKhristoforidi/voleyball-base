import { initials } from "@/lib/roster";
import { cn } from "@/lib/utils";

const SIZE = {
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-16 text-xl",
} as const;

/** Round initials avatar. */
export function Avatar({ name, size = "md", className }: { name: string; size?: keyof typeof SIZE; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-surface-secondary font-semibold text-foreground/80",
        SIZE[size],
        className,
      )}
    >
      {initials(name)}
    </span>
  );
}
