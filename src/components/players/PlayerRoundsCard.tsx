import { Card, SectionTitle } from "@/components/ui";
import type { PlayerRounds } from "@/types/domain";

/** Rounds of the last 90 days on the public player page; nothing if none. */
export function PlayerRoundsCard({ rounds }: { rounds?: PlayerRounds }) {
  if (!rounds || rounds.played === 0) return null;
  const rate = Math.round((rounds.won / rounds.played) * 100);
  return (
    <>
      <SectionTitle>Партии</SectionTitle>
      <Card>
        <div className="flex items-baseline justify-between gap-3">
          <div className="text-2xl font-bold tabular-nums">{`${rounds.won} из ${rounds.played}`}</div>
          <div className="text-sm text-muted">{`${rate}% побед`}</div>
        </div>
        <p className="mt-1 text-sm text-muted">выиграно партий за 3 месяца</p>
        {rounds.partners.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-medium uppercase tracking-wide text-muted">Чаще выигрывает с</p>
            <ul className="mt-1.5 flex flex-col gap-1 text-[15px]">
              {rounds.partners.map((p) => (
                <li key={p.player_id}>{`${p.full_name} · ${p.won} из ${p.played}`}</li>
              ))}
            </ul>
          </div>
        )}
      </Card>
    </>
  );
}
