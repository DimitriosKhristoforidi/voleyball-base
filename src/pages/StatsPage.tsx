/** /stats — public list of players: rating and attendance. No login. */
import { StatsSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { useMemo, useState } from "react";
import { usePublicStats } from "@/queries/publicQueries";
import { useNavigate } from "react-router-dom";
import { GitCompare, Volleyball } from "lucide-react";
import {
  Avatar,
  Banner,
  Button,
  EmptyState,
  ListRow,
  Pill,
  Rating,
  ScreenHeader,
  useRevealAfterLoad,
} from "@/components/ui";
import { PublicShell } from "@/components/layout/PublicShell";
import { positionsText } from "@/lib/players";
import { plural } from "@/lib/plural";
import type { PublicPlayerStats, PublicStats } from "@/types/domain";

type Sort = "rating" | "attendance";

export default function StatsPage() {
  const navigate = useNavigate();
  const [sort, setSort] = useState<Sort>("rating");

  const statsQuery = usePublicStats();
  const stats: PublicStats | null = statsQuery.data ?? null;
  const reveal = useRevealAfterLoad(!stats && !statsQuery.error);
  // A failed background refresh keeps what is already on screen.
  const error = !stats && statsQuery.error ? (statsQuery.error instanceof Error ? statsQuery.error.message : "Не удалось загрузить") : null;

  const players = useMemo(() => {
    const list = [...(stats?.players ?? [])];
    // Unrated players (rating null) sort as -1, i.e. after everyone rated.
    const byRating = (a: PublicPlayerStats, b: PublicPlayerStats) => (b.rating ?? -1) - (a.rating ?? -1);
    return sort === "rating"
      ? list.sort((a, b) => byRating(a, b) || a.full_name.localeCompare(b.full_name, "ru"))
      : list.sort((a, b) => b.attended_90 - a.attended_90 || byRating(a, b));
  }, [stats, sort]);

  return (
    <PublicShell width="medium">
      <ScreenHeader
        title="Статистика"
        subtitle="Оценки ребят и посещаемость за 3 месяца"
        actions={
          <Button variant="secondary" onClick={() => navigate("/stats/compare")}>
            <GitCompare />
            Сравнить
          </Button>
        }
      />
      {error && <Banner tone="danger" className="mb-3">{error}</Banner>}
      {/* Sort pills are static: drawn at once, only the list waits. */}
      {(!stats || players.length > 0) && !error && (
        <div className="mb-2 flex gap-2">
          <Pill variant="filter" size="sm" active={sort === "rating"} onClick={() => setSort("rating")}>
            Рейтинг
          </Pill>
          <Pill variant="filter" size="sm" active={sort === "attendance"} onClick={() => setSort("attendance")}>
            Посещаемость
          </Pill>
        </div>
      )}
      {!stats && !error ? (
        <StatsSkeleton />
      ) : players.length === 0 ? (
        <EmptyState title="Пока пусто" description="Игроков ещё нет" icon={Volleyball} />
      ) : (
        <>
          <div className={reveal ? "anim-stagger" : undefined}>
            {players.map((p, i) => {
              // In the rating list only rated players get a place.
              const place = sort === "attendance" || p.rating != null ? i + 1 : null;
              return (
              <ListRow
                key={p.id}
                to={`/stats/${p.id}`}
                leading={
                  <span className="flex items-center gap-2">
                    <span className="w-5 text-right text-sm tabular-nums text-muted">{place ?? ""}</span>
                    <Avatar name={p.full_name} />
                  </span>
                }
                title={p.full_name}
                subtitle={positionsText(p.positions) || "позиция не указана"}
                trailing={
                  <span className="flex flex-col items-end gap-0.5">
                    {p.rating != null ? (
                      <Rating label="Рейтинг" value={p.rating} />
                    ) : (
                      <span className="text-sm text-muted">мало оценок</span>
                    )}
                    <span className="text-xs tabular-nums text-muted">
                      {p.attended_90} из {p.games_90} {plural(p.games_90, "игры", "игр", "игр")}
                      {p.games_total > p.attended_90 && ` · всего ${p.games_total}`}
                    </span>
                  </span>
                }
              />
              );
            })}
          </div>
        </>
      )}
    </PublicShell>
  );
}
