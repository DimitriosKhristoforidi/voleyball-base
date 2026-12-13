import { RatingLogSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { useNavigate, useParams } from "react-router-dom";
import { CalendarX, ChevronLeft, Star } from "lucide-react";
import { Banner, EmptyState, IconButton, Skeleton } from "@/components/ui";
import { PageContainer } from "@/components/layout/PageContainer";
import { RatingLogCard } from "@/components/ratings/RatingLogCard";
import { formatDateHeadingRu, formatTimeOrTbd } from "@/lib/date";
import { useRatingLog } from "@/queries/adminQueries";
import { useRatingAccess } from "@/lib/useRatingAccess";
import { NoRatingAccess } from "./RatingsPage";

/** Who rated whom in one game: a card per rater, in submission order. */
export default function RatingLogPage() {
  const { gameId = "" } = useParams();
  const navigate = useNavigate();
  const access = useRatingAccess();
  const query = useRatingLog(gameId, access?.can_view === true);
  const log = query.data?.log ?? null;
  const game = query.data?.game ?? null;
  const error = query.error ? (query.error instanceof Error ? query.error.message : "Ошибка загрузки") : null;

  if (access && !access.can_view) return <NoRatingAccess />;
  const loading = !access || (!log && !error);

  return (
    <PageContainer narrow className="flex flex-col gap-4">
      <div>
        <IconButton label="Назад" onClick={() => navigate("/ratings")}>
          <ChevronLeft />
        </IconButton>
        <h1 className="mt-3 text-[28px] font-bold leading-tight tracking-tight">Кто как оценил</h1>
        {loading ? (
          <div className="mt-1 flex h-[22px] items-center">
            <Skeleton className="h-4 w-44" />
          </div>
        ) : game && (
          <p className="mt-1 text-[15px] text-muted">
            {[formatDateHeadingRu(game.game_date), formatTimeOrTbd(game.start_time, game.end_time), game.venue?.name]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
      </div>
      {error && <Banner tone="danger">{error}</Banner>}
      {loading ? (
        <RatingLogSkeleton />
      ) : query.data && !game ? (
        <EmptyState icon={CalendarX} title="Игра не найдена" description="Её удалили или ссылка неверная." />
      ) : log?.length === 0 ? (
        <EmptyState icon={Star} title="Пока никто не оценил" />
      ) : (
        log?.map((s) => <RatingLogCard key={s.id} submission={s} />)
      )}
    </PageContainer>
  );
}
