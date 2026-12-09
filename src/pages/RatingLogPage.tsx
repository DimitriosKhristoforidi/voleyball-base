import { useEffect, useState } from "react";
import { RatingLogSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, Star } from "lucide-react";
import { Banner, EmptyState, IconButton } from "@/components/ui";
import { PageContainer } from "@/components/layout/PageContainer";
import { RatingLogCard } from "@/components/ratings/RatingLogCard";
import { formatDateHeadingRu, formatTime } from "@/lib/date";
import { useRatingAccess } from "@/lib/useRatingAccess";
import { gamesService } from "@/services/gamesService";
import { ratingLogService } from "@/services/ratingLogService";
import type { GameWithVenue, RatingLogSubmission } from "@/types/domain";
import { NoRatingAccess } from "./RatingsPage";

/** Who rated whom in one game: a card per rater, in submission order. */
export default function RatingLogPage() {
  const { gameId = "" } = useParams();
  const navigate = useNavigate();
  const access = useRatingAccess();
  const [log, setLog] = useState<RatingLogSubmission[] | null>(null);
  const [game, setGame] = useState<GameWithVenue | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!access?.can_view) return;
    Promise.all([ratingLogService.getGameLog(gameId), gamesService.getById(gameId)])
      .then(([l, g]) => {
        setLog(l);
        setGame(g);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Ошибка загрузки"));
  }, [access?.can_view, gameId]);

  if (!access) return <RatingLogSkeleton />;
  if (!access.can_view) return <NoRatingAccess />;
  if (!log && !error) return <RatingLogSkeleton />;

  return (
    <PageContainer narrow className="flex flex-col gap-4">
      <div>
        <IconButton label="Назад" onClick={() => navigate("/ratings")}>
          <ChevronLeft />
        </IconButton>
        <h1 className="mt-3 text-[28px] font-bold leading-tight tracking-tight">Кто как оценил</h1>
        {game && (
          <p className="mt-1 text-[15px] text-muted">
            {[formatDateHeadingRu(game.game_date), formatTime(game.start_time), game.venue?.name]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
      </div>
      {error && <Banner tone="danger">{error}</Banner>}
      {log?.length === 0 ? (
        <EmptyState icon={Star} title="Пока никто не оценил" />
      ) : (
        log?.map((s) => <RatingLogCard key={s.id} submission={s} />)
      )}
    </PageContainer>
  );
}
