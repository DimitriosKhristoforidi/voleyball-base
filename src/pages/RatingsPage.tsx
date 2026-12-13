import { RatingsSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { KeyRound, Lock, Star } from "lucide-react";
import { Banner, EmptyState, IconButton, ListRow, ScreenHeader } from "@/components/ui";
import { PageContainer } from "@/components/layout/PageContainer";
import { useNavigate } from "react-router-dom";
import { formatDateHeadingRu, formatTimeOrTbd } from "@/lib/date";
import { plural } from "@/lib/plural";
import { useRatingGames } from "@/queries/adminQueries";
import { useRatingAccess } from "@/lib/useRatingAccess";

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
  const query = useRatingGames(access?.can_view === true);
  const games = query.data ?? null;
  const error = query.error ? (query.error instanceof Error ? query.error.message : "Ошибка загрузки") : null;

  if (!access) {
    return (
      <PageContainer narrow>
        <ScreenHeader title="Оценки" subtitle="Кто кого как оценил" />
        <RatingsSkeleton />
      </PageContainer>
    );
  }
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
        <RatingsSkeleton />
      ) : games?.length === 0 ? (
        <EmptyState icon={Star} title="Оценок пока нет" description="Здесь появятся игры, которые ребята оценили." />
      ) : (
        <div>
          {games?.map((g) => (
            <ListRow
              key={g.game_id}
              to={`/ratings/${g.game_id}`}
              title={formatDateHeadingRu(g.game_date)}
              subtitle={[formatTimeOrTbd(g.start_time, null), g.venue_name].filter(Boolean).join(" · ")}
              trailing={
                <span className="text-[13px] text-muted">
                  {g.raters} {plural(g.raters, "оценил", "оценили", "оценили")}
                </span>
              }
            />
          ))}
        </div>
      )}
    </PageContainer>
  );
}
