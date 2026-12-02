import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PageContainerProps {
  children: ReactNode;
  /** Centered ~720px column for list screens. */
  narrow?: boolean;
  className?: string;
}

export function PageContainer({ children, narrow, className }: PageContainerProps) {
  return (
    <div className={cn(narrow && "mx-auto w-full max-w-[720px]", className)}>
      {children}
    </div>
  );
}
