import { useEffect, useState } from "react";
import { RatingAccessSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { useNavigate } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { AppSwitch, Banner, IconButton, ListRow, SkeletonGroup, SkeletonList } from "@/components/ui";
import { PageContainer } from "@/components/layout/PageContainer";
import { useRatingAccess } from "@/lib/useRatingAccess";
import { ratingLogService } from "@/services/ratingLogService";
import type { RatingAccessRow } from "@/types/domain";
import { NoRatingAccess } from "./RatingsPage";

/** Owner only: which admin accounts may read the rating log. */
export default function RatingAccessPage() {
  const navigate = useNavigate();
  const access = useRatingAccess();
  const [rows, setRows] = useState<RatingAccessRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    if (!access?.is_owner) return;
    ratingLogService
      .listAccess()
      .then(setRows)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Ошибка загрузки"));
  }, [access?.is_owner]);

  async function toggle(row: RatingAccessRow, canView: boolean) {
    setError(null);
    setBusy(row.user_id);
    try {
      await ratingLogService.setAccess(row.user_id, canView);
      setRows((rs) => rs?.map((r) => (r.user_id === row.user_id ? { ...r, can_view: canView } : r)) ?? rs);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить");
    } finally {
      setBusy(null);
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
      {error && <Banner tone="danger">{error}</Banner>}
      {!rows ? (
        !error && (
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
              subtitle={r.is_owner ? "владелец" : r.can_view ? "видит оценки" : "не видит оценки"}
              trailing={
                <AppSwitch
                  ariaLabel={`Видит оценки: ${r.email}`}
                  isSelected={r.can_view}
                  isDisabled={r.is_owner || busy === r.user_id}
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
