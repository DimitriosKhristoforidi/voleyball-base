/** Public player card: skills vs group, attendance, rounds (used on /stats/:id and /me). */
import { Link } from "react-router-dom";
import { ChevronLeft, GitCompare } from "lucide-react";
import {
  Avatar,
  Button,
  Card,
  Rating,
  SectionTitle,
} from "@/components/ui";
import { PositionChips } from "@/components/players/PositionChips";
import { SkillRadar } from "@/components/players/SkillRadar";
import { SkillBars } from "@/components/players/SkillBars";
import { RatingHistoryChart } from "@/components/players/RatingHistoryChart";
import { PlayerRoundsCard } from "@/components/players/PlayerRoundsCard";
import { formatDateShortRu } from "@/lib/date";
import { cn } from "@/lib/utils";
import {
  PLAYER_SKILL_FIELDS,
  PLAYER_SKILL_RADAR_ORDER,
  PLAYER_VOLLEY_SKILL_FIELDS,
  type PublicPlayer,
} from "@/types/domain";

export function PublicPlayerView({ player, back = true }: { player: PublicPlayer; back?: boolean }) {
  const showAvg = player.source === "peers" && Object.values(player.group_avg).some((v) => v != null);

  return (
    <>
      <div className={cn("flex items-center", back ? "justify-between" : "justify-end")}>
        {back && (
          <Button asChild variant="secondary" size="icon">
            <Link to="/stats" aria-label="Ко всем игрокам" title="Ко всем игрокам">
              <ChevronLeft />
            </Link>
          </Button>
        )}
        <Button asChild variant="secondary">
          <Link to={`/stats/compare?a=${player.id}`}>
            <GitCompare />
            Сравнить
          </Link>
        </Button>
      </div>

      <div className="mt-4 flex items-center gap-4">
        <Avatar name={player.full_name} size="lg" />
        <div className="min-w-0">
          <h1 className="text-[26px] font-bold leading-tight tracking-tight">{player.full_name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 text-[15px] text-muted">
            {player.rating != null && <Rating label="Рейтинг" value={player.rating} />}
            <span>{player.source === "peers" ? `оценок от ребят: ${player.peer_count}` : "мало оценок"}</span>
          </div>
        </div>
      </div>
      {player.positions.length > 0 && <PositionChips positions={player.positions} className="mt-4" />}

      {(player.history?.length ?? 0) >= 2 && (
        <>
          <SectionTitle>Рост</SectionTitle>
          <Card>
            <p className="mb-2 text-sm text-muted">Средняя оценка от ребят по месяцам</p>
            <RatingHistoryChart points={player.history!} />
          </Card>
        </>
      )}

      <SectionTitle>Посещаемость</SectionTitle>
      <Card>
        <div className="flex items-baseline justify-between gap-3">
          <div className="text-2xl font-bold tabular-nums">
            {player.attended_90} из {player.games_90}
          </div>
          <div className="text-sm text-muted">за 3 месяца · всего игр {player.games_total}</div>
        </div>
        {player.recent.length > 0 && (
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span>Последние игры, старые слева:</span>
            <span className="flex items-center gap-1">
              <span className="inline-block size-2.5 rounded-full bg-accent" /> был
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block size-2.5 rounded-full border border-border bg-background" /> не был
            </span>
          </p>
        )}
        {player.recent.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5" aria-label="Последние игры">
            {[...player.recent].reverse().map((r) => (
              <span
                key={r.game_date}
                title={`${formatDateShortRu(r.game_date)}: ${r.attended ? "был" : "не был"}`}
                className={cn(
                  "size-5 rounded-full",
                  r.attended ? "bg-accent" : "border-[1.5px] border-border bg-background",
                )}
              />
            ))}
          </div>
        )}
      </Card>

      <PlayerRoundsCard rounds={player.rounds} />

      <SectionTitle
        action={
          showAvg && (
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <span className="inline-block w-4 border-t-[1.5px] border-dashed border-muted" /> среднее по группе
            </span>
          )
        }
      >
        Навыки
      </SectionTitle>
      {player.source !== "peers" ? (
        <Card>
          <p className="text-[15px] text-muted">Пока мало оценок — нужно 3 оценки за 90 дней</p>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {[
            { title: "Общие", radar: PLAYER_SKILL_RADAR_ORDER, bars: PLAYER_SKILL_FIELDS },
            { title: "Волейбольные", radar: PLAYER_VOLLEY_SKILL_FIELDS, bars: PLAYER_VOLLEY_SKILL_FIELDS },
          ].map((g) => (
            <Card key={g.title}>
              <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{g.title}</div>
              <div className="flex justify-center">
                <SkillRadar player={player.skills} fields={g.radar} overlays={[{ values: player.group_avg, tone: "muted" }]} />
              </div>
              <div className="mt-3">
                <SkillBars fields={g.bars} values={player.skills} average={player.group_avg} />
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
