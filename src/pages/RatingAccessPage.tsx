import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RatingAccessSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { useNavigate } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { AppSwitch, Banner, IconButton, ListRow, SkeletonGroup, SkeletonList } from "@/components/ui";
import { PageContainer } from "@/components/layout/PageContainer";
import { useRatingAccess } from "@/lib/useRatingAccess";
import { ratingLogService } from "@/services/ratingLogService";
import type { RatingAccessRow } from "@/types/domain";
import { useRatingAccessList } from "@/queries/adminQueries";
import { qk } from "@/queries/keys";
import { NoRatingAccess } from "./RatingsPage";

/** Owner only: which admin accounts may read the rating log. */
export default function RatingAccessPage() {
  const navigate = useNavigate();
  const access = useRatingAccess();
  const client = useQueryClient();
  const query = useRatingAccessList(access?.is_owner === true);
  const rows = query.data ?? null;
  const [error, setError] = useState<string | null>(null);
  const loadError = query.error instanceof Error ? query.error.message : null;

  // Tap changes the cache at once; a failed save rolls back only this row.
  async function toggle(row: RatingAccessRow, canView: boolean) {
    setError(null);
    const patch = (value: boolean) =>
      client.setQueryData<RatingAccessRow[]>(qk.ratingAccessList, (rs) =>
        rs?.map((r) => (r.user_id === row.user_id ? { ...r, can_view: value } : r)),
      );
    patch(canView);
    try {
      await ratingLogService.setAccess(row.user_id, canView);
    } catch (e) {
      patch(!canView);
      setError(e instanceof Error ? e.message : "Не удалось сохранить");
    }
  }

  if (!access) return <RatingAccessSkeleton />;
  if (!access.is_owner) return <NoRatingAccess />;

  return (
    <PageContainer narrow className="flex flex-col gap-4">
      <div>
        <IconButton label="Назад" onClick={() => navigate("/ratings")}>
          <ChevronLeft />
        </IconButton>
        <h1 className="mt-3 text-[28px] font-bold leading-tight tracking-tight">Доступ к оценкам</h1>
        <p className="mt-1 text-[15px] text-muted">Кто из админов видит, кто кого как оценил.</p>
      </div>
      {(error ?? loadError) && <Banner tone="danger">{error ?? loadError}</Banner>}
      {!rows ? (
        !loadError && (
          <SkeletonGroup>
            <SkeletonList rows={4} trailing="switch" />
          </SkeletonGroup>
        )
      ) : (
        <div>
          {rows.map((r) => (
            <ListRow
              key={r.user_id}
              title={r.email}
              subtitle={r.is_owner ? "владелец, видит всегда" : r.can_view ? "видит оценки" : "не видит оценки"}
              trailing={
                <AppSwitch
                  ariaLabel={`Видит оценки: ${r.email}`}
                  isSelected={r.can_view}
                  isDisabled={r.is_owner}
                  onChange={(v) => void toggle(r, v)}
                />
              }
            />
          ))}
        </div>
      )}
    </PageContainer>
  );
}
