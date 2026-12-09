import { useEffect, useState } from "react";
import { RatingsSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { KeyRound, Lock, Star } from "lucide-react";
import { Banner, EmptyState, IconButton, ListRow, ScreenHeader, SkeletonGroup, SkeletonList } from "@/components/ui";
import { PageContainer } from "@/components/layout/PageContainer";
import { useNavigate } from "react-router-dom";
import { formatDateRu, formatTime } from "@/lib/date";
import { useRatingAccess } from "@/lib/useRatingAccess";
import { ratingLogService } from "@/services/ratingLogService";
import type { RatingLogGame } from "@/types/domain";

export function NoRatingAccess() {
  return (
    <PageContainer narrow>
      <ScreenHeader title="Оценки" />
      <EmptyState icon={Lock} title="Нет доступа" description="Журнал оценок видят владелец и те, кому он открыл доступ." />
    </PageContainer>
  );
}

/** Games that have rating submissions, newest first. */
export default function RatingsPage() {
  const access = useRatingAccess();
  const navigate = useNavigate();
  const [games, setGames] = useState<RatingLogGame[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!access?.can_view) return;
    ratingLogService
      .listGames()
      .then(setGames)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Ошибка загрузки"));
  }, [access?.can_view]);

  if (!access) return <RatingsSkeleton />;
  if (!access.can_view) return <NoRatingAccess />;

  return (
    <PageContainer narrow>
      <ScreenHeader
        title="Оценки"
        subtitle="Кто кого как оценил"
        actions={
          access.is_owner && (
            <IconButton label="Доступ к оценкам" onClick={() => navigate("/ratings/access")}>
              <KeyRound className="size-5" />
            </IconButton>
          )
        }
      />
      {error && (
        <Banner tone="danger" className="mb-3">
          {error}
        </Banner>
      )}
      {!games && !error ? (
        <SkeletonGroup>
          <SkeletonList rows={4} trailing="text" />
        </SkeletonGroup>
      ) : games?.length === 0 ? (
        <EmptyState icon={Star} title="Оценок пока нет" description="Здесь появятся игры, которые ребята оценили." />
      ) : (
        <div>
          {games?.map((g) => (
            <ListRow
              key={g.game_id}
              to={`/ratings/${g.game_id}`}
              title={formatDateRu(g.game_date)}
              subtitle={[formatTime(g.start_time), g.venue_name].filter(Boolean).join(" · ")}
              trailing={<span className="text-[13px] text-muted">{g.raters} оценили</span>}
            />
          ))}
        </div>
      )}
    </PageContainer>
  );
}
