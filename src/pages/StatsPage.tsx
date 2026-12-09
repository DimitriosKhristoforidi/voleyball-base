/** /stats — public list of players: rating and attendance. No login. */
import { StatsSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { useEffect, useMemo, useState } from "react";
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
} from "@/components/ui";
import { PublicShell } from "@/components/layout/PublicShell";
import { positionsText } from "@/lib/players";
import { publicStatsService } from "@/services/publicStatsService";
import type { PublicPlayerStats, PublicStats } from "@/types/domain";

type Sort = "rating" | "attendance";

export default function StatsPage() {
  const navigate = useNavigate();
  const [stats, setStats] = useState<PublicStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState<Sort>("rating");

  useEffect(() => {
    publicStatsService
      .getStats()
      .then(setStats)
      .catch((e) => setError(e instanceof Error ? e.message : "Не удалось загрузить"));
  }, []);

  const players = useMemo(() => {
    const list = [...(stats?.players ?? [])];
    // Unrated players (rating null) sort as -1, i.e. after everyone rated.
    const byRating = (a: PublicPlayerStats, b: PublicPlayerStats) => (b.rating ?? -1) - (a.rating ?? -1);
    return sort === "rating"
      ? list.sort((a, b) => byRating(a, b) || a.full_name.localeCompare(b.full_name, "ru"))
      : list.sort((a, b) => b.attended_90 - a.attended_90 || byRating(a, b));
  }, [stats, sort]);

  return (
    <PublicShell wide>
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
      {!stats && !error ? (
        <StatsSkeleton />
      ) : players.length === 0 ? (
        <EmptyState title="Пока пусто" description="Игроков ещё нет" icon={Volleyball} />
      ) : (
        <>
          <div className="mb-2 flex gap-2">
            <Pill variant="filter" size="sm" active={sort === "rating"} onClick={() => setSort("rating")}>
              Рейтинг
            </Pill>
            <Pill variant="filter" size="sm" active={sort === "attendance"} onClick={() => setSort("attendance")}>
              Посещаемость
            </Pill>
          </div>
          <div>
            {players.map((p, i) => (
              <ListRow
                key={p.id}
                to={`/stats/${p.id}`}
                leading={
                  <span className="flex items-center gap-2">
                    <span className="w-5 text-right text-sm tabular-nums text-muted">{i + 1}</span>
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
                      {p.attended_90}/{p.games_90} · {p.games_total} всего
                    </span>
                  </span>
                }
              />
            ))}
          </div>
        </>
      )}
    </PublicShell>
  );
}
