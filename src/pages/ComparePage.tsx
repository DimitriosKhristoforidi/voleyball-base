/** /stats/compare?a=&b= — two players' skills overlaid. No login. */
import { CompareSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { useMemo } from "react";
import { usePublicStats } from "@/queries/publicQueries";
import { useSearchParams } from "react-router-dom";
import { AppSelect, Banner, Card, SectionTitle, ScreenHeader } from "@/components/ui";
import { PublicShell } from "@/components/layout/PublicShell";
import { SkillRadar } from "@/components/players/SkillRadar";
import { cn } from "@/lib/utils";
import {
  PLAYER_ALL_SKILL_FIELDS,
  PLAYER_SKILL_LABEL_ALL,
  PLAYER_SKILL_RADAR_ORDER,
  PLAYER_VOLLEY_SKILL_FIELDS,
  type PublicStats,
} from "@/types/domain";
import { formatDecimal } from "@/lib/number";

export default function ComparePage() {
  const [params, setParams] = useSearchParams();

  const statsQuery = usePublicStats();
  const stats: PublicStats | null = statsQuery.data ?? null;
  // A failed background refresh keeps what is already on screen.
  const error = !stats && statsQuery.error ? (statsQuery.error instanceof Error ? statsQuery.error.message : "Не удалось загрузить") : null;

  const options = useMemo(
    () => (stats?.players ?? []).map((p) => ({ id: p.id, label: p.full_name })),
    [stats],
  );
  const a = stats?.players.find((p) => p.id === params.get("a")) ?? null;
  const b = stats?.players.find((p) => p.id === params.get("b")) ?? null;

  function pick(key: "a" | "b", v: string | null) {
    const next = new URLSearchParams(params);
    if (v) next.set(key, v);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  return (
    <PublicShell>
      <ScreenHeader title="Сравнение" />
      {error && <Banner tone="danger">{error}</Banner>}
      {!stats && !error ? (
        <CompareSkeleton />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:max-w-2xl">
            <div className="flex flex-col gap-1.5">
              <span className="flex items-center gap-1.5 text-sm font-medium">
                <span className="size-2.5 rounded-full bg-accent" /> Игрок 1
              </span>
              <AppSelect ariaLabel="Игрок 1" value={a?.id ?? null} onChange={(v) => pick("a", v)} options={options} placeholder="Выбрать" />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="flex items-center gap-1.5 text-sm font-medium">
                <span className="size-2.5 rounded-full bg-money" /> Игрок 2
              </span>
              <AppSelect ariaLabel="Игрок 2" value={b?.id ?? null} onChange={(v) => pick("b", v)} options={options} placeholder="Выбрать" />
            </div>
          </div>

          {a && b ? (
            <>
              {(a.rating == null || b.rating == null) && (
                <Banner tone="info" className="mt-4">
                  {[a, b]
                    .filter((p) => p.rating == null)
                    .map((p) => p.full_name)
                    .join(" и ")}
                  : пока мало оценок, навыки на графике и в таблице есть только у того, кого оценили.
                </Banner>
              )}
              <div className="md:grid md:grid-cols-2 md:gap-4">
              {[
                { title: "Общие", fields: PLAYER_SKILL_RADAR_ORDER },
                { title: "Волейбольные", fields: PLAYER_VOLLEY_SKILL_FIELDS },
              ].map((g) => (
                <Card key={g.title} className="mt-4">
                  <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{g.title}</div>
                  <div className="flex justify-center">
                    <SkillRadar player={a.skills} fields={g.fields} overlays={[{ values: b.skills, tone: "money" }]} />
                  </div>
                </Card>
              ))}
              </div>
              <SectionTitle>Итог</SectionTitle>
              <CompareRows
                rows={[
                  ["Рейтинг", a.rating, b.rating, true],
                  ["Игр за 3 мес.", a.attended_90, b.attended_90, false],
                ]}
              />
              <SectionTitle>Навыки</SectionTitle>
              <CompareRows
                rows={PLAYER_ALL_SKILL_FIELDS.map((f) => [PLAYER_SKILL_LABEL_ALL[f], a.skills[f], b.skills[f], true])}
              />
            </>
          ) : (
            <p className="mt-6 text-center text-[15px] text-muted">Выбери двух игроков</p>
          )}
        </>
      )}
    </PublicShell>
  );
}

type CompareRow = readonly [label: string, a: number | null | undefined, b: number | null | undefined, decimal: boolean];

/** Player 1 on the left, player 2 on the right, the better value in bold. */
function CompareRows({ rows }: { rows: CompareRow[] }) {
  return (
    <div className="md:max-w-2xl">
      {rows.map(([label, va, vb, decimal]) => (
        <div key={label} className="grid grid-cols-[3rem_1fr_3rem] items-center border-b border-border/70 py-2.5 text-[15px] last:border-b-0">
          <span className={cn("tabular-nums", va != null && vb != null && va > vb && "font-bold")}>{show(va, decimal)}</span>
          <span className="text-center text-muted">{label}</span>
          <span className={cn("text-right tabular-nums text-money-soft-foreground", va != null && vb != null && vb > va && "font-bold")}>
            {show(vb, decimal)}
          </span>
        </div>
      ))}
    </div>
  );
}

/** One decimal for scores (7,0, 7,5), whole numbers for counts, «—» when unknown. */
function show(v: number | null | undefined, decimal: boolean): string {
  if (v == null) return "—";
  return decimal ? formatDecimal(v) : String(v);
}
