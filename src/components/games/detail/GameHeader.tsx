import type { ReactNode } from "react";
import { ChevronLeft, MapPin } from "lucide-react";
import { IconButton } from "@/components/ui";
import { formatDateHeadingRu, formatTimeOrTbd } from "@/lib/date";
import { GAME_STATUS_LABEL_RU, type GameDetail } from "@/types/domain";
import { cn } from "@/lib/utils";

interface GameHeaderProps {
  game: GameDetail;
  onBack: () => void;
  menu: ReactNode;
}

export function GameHeader({ game, onBack, menu }: GameHeaderProps) {
  const venue = game.venue;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <IconButton label="Назад" onClick={onBack}>
          <ChevronLeft />
        </IconButton>
        {menu}
      </div>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-[28px] font-bold leading-tight tracking-tight">
            {formatDateHeadingRu(game.game_date)}
          </h1>
          {game.status !== "planned" && (
            <span
              className={cn(
                "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                game.status === "cancelled"
                  ? "bg-danger-soft text-danger-soft-foreground"
                  : "bg-surface-secondary text-muted",
              )}
            >
              {GAME_STATUS_LABEL_RU[game.status]}
            </span>
          )}
        </div>
        {game.title?.trim() && (
          <div className="mt-0.5 text-[17px] font-semibold">{game.title}</div>
        )}
        <div className="mt-1 text-[15px] text-muted">
          {formatTimeOrTbd(game.start_time, game.end_time)}
          {venue && (
            <>
              {" · "}
              {venue.map_url ? (
                <a
                  href={venue.map_url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="-my-2.5 inline-flex items-center gap-0.5 py-2.5 text-foreground underline-offset-4 hover:underline"
                >
                  {venue.name}
                  <MapPin className="size-3.5" />
                </a>
              ) : (
                venue.name
              )}
            </>
          )}
        </div>
        {venue?.address && (
          <div className="mt-0.5 text-[13px] text-muted">{venue.address}</div>
        )}
      </div>
    </div>
  );
}
