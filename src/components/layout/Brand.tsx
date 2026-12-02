import { Volleyball } from "lucide-react";
import { cn } from "@/lib/utils";

interface BrandProps {
  className?: string;
}

export function Brand({ className }: BrandProps) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <span className="flex size-9 items-center justify-center rounded-full bg-accent text-accent-foreground">
        <Volleyball className="size-5" />
      </span>
      <span className="text-[17px] font-bold tracking-tight">Волейбол</span>
    </div>
  );
}
