import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Merge conditional class names and resolve Tailwind conflicts. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/**
 * Radix focuses the first field when a dialog opens. On a phone that pops the
 * keyboard over the form before the person chose what to fill, so on touch
 * screens the dialog itself gets the focus (fields with `autoFocus` still win).
 */
export function touchSafeOpenAutoFocus(handler?: (e: Event) => void) {
  return (e: Event) => {
    handler?.(e);
    if (!e.defaultPrevented && typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches) {
      e.preventDefault();
    }
  };
}
