import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { IconButton } from "./IconButton";

interface ScreenHeaderProps {
  title: string;
  /** Text, or an inline Skeleton while it loads. */
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** Where «Назад» leads: for screens outside the bottom tabs (QR, receipts…). */
  back?: string;
}

/** Big left-aligned title of a list screen with optional round actions. */
export function ScreenHeader({ title, subtitle, actions, back }: ScreenHeaderProps) {
  return (
    <div className="mb-4 pt-1">
      {back && <BackButton to={back} />}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className={back ? "mt-3 text-[28px] font-bold leading-tight tracking-tight" : "text-[28px] font-bold leading-tight tracking-tight"}>
            {title}
          </h1>
          {subtitle && <p className="mt-1 text-[15px] text-muted">{subtitle}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

function BackButton({ to }: { to: string }) {
  const navigate = useNavigate();
  return (
    <IconButton label="Назад" onClick={() => navigate(to)}>
      <ChevronLeft />
    </IconButton>
  );
}
