/** Public player card: name row, attendance and rounds tiles, growth; skills on the right on a computer (/stats/:id and /me). */
import type { ReactNode } from "react";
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
import { plural } from "@/lib/plural";
import {
  PLAYER_SKILL_FIELDS,
  PLAYER_SKILL_RADAR_ORDER,
  PLAYER_VOLLEY_SKILL_FIELDS,
  type PublicPlayer,
} from "@/types/domain";

export function PublicPlayerView({
  player,
  back = true,
  actions,
}: {
  player: PublicPlayer;
  back?: boolean;
  /** More buttons beside «Сравнить» (the «Я» tab adds «Это не я»). */
  actions?: ReactNode;
}) {
  return (
    <div data-layout="columns" className="md:grid md:grid-cols-2 md:items-start md:gap-x-10">
      <div>
        <PlayerHead player={player} back={back} actions={actions} />
        {player.positions.length > 0 && <PositionChips positions={player.positions} className="mt-4" />}
        <PlayerTiles player={player} />
        <PlayerGrowth player={player} />
      </div>

      <div>
        <PlayerSkills player={player} titleClassName="md:mt-0" />
      </div>
    </div>
  );
}

/** «Рост»: the monthly average from peers, when there are at least two months. */
export function PlayerGrowth({ player }: { player: PublicPlayer }) {
  if ((player.history?.length ?? 0) < 2) return null;
  return (
    <>
      <SectionTitle>Рост</SectionTitle>
      <Card>
        <p className="mb-2 text-sm text-muted">Средняя оценка от ребят по месяцам</p>
        <RatingHistoryChart points={player.history!} />
      </Card>
    </>
  );
}

/** «Навыки» against the group average, or «Пока мало оценок». */
export function PlayerSkills({ player, titleClassName }: { player: PublicPlayer; titleClassName?: string }) {
  const showAvg = player.source === "peers" && Object.values(player.group_avg).some((v) => v != null);
  return (
    <>
      <SectionTitle
        className={titleClassName}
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

/** Back, avatar, name with the rating line, and the actions — one row. */
function PlayerHead({ player, back, actions }: { player: PublicPlayer; back: boolean; actions?: ReactNode }) {
  return (
    <div data-row="head" className="flex items-center gap-3">
      {back && (
        <Button asChild variant="secondary" size="icon" className="shrink-0">
          <Link to="/stats" aria-label="Ко всем игрокам" title="Ко всем игрокам">
            <ChevronLeft />
          </Link>
        </Button>
      )}
      <Avatar name={player.full_name} size="lg" />
      <div className="min-w-0 flex-1">
        <h1 className="break-words text-[24px] font-bold leading-tight tracking-tight md:text-[26px]">
          {player.full_name}
        </h1>
        <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[15px] text-muted">
          {player.rating != null && <Rating label="Рейтинг" value={player.rating} />}
          {player.rating != null && <span aria-hidden>·</span>}
          <span>
            {player.source === "peers"
              ? `${player.peer_count} ${plural(player.peer_count, "оценка", "оценки", "оценок")}`
              : "мало оценок"}
          </span>
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center">
        <Button asChild variant="secondary" className="max-sm:size-11 max-sm:px-0">
          <Link to={`/stats/compare?a=${player.id}`} aria-label="Сравнить" title="Сравнить">
            <GitCompare />
            <span className="max-sm:hidden">Сравнить</span>
          </Link>
        </Button>
        {actions}
      </div>
    </div>
  );
}

/** Attendance and rounds as two numbers; partners in one line. */
export function PlayerTiles({ player }: { player: PublicPlayer }) {
  const rounds = player.rounds && player.rounds.played > 0 ? player.rounds : null;
  return (
    <>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Tile value={`${player.attended_90} из ${player.games_90}`} label="игр за 3 месяца" />
        {rounds && (
          <Tile
            value={`${Math.round((rounds.won / rounds.played) * 100)}%`}
            label={`побед в партиях, ${rounds.won} из ${rounds.played}`}
          />
        )}
      </div>
      {rounds && rounds.partners.length > 0 && (
        <p className="mt-2.5 text-sm text-muted">
          {`Чаще выигрывает с: ${rounds.partners.map((p) => p.full_name).join(", ")}`}
        </p>
      )}
    </>
  );
}

function Tile({ value, label }: { value: string; label: string }) {
  return (
    <Card className="p-3.5">
      <div className="text-[22px] font-bold leading-tight tabular-nums">{value}</div>
      <div className="mt-0.5 text-[13px] leading-snug text-muted">{label}</div>
    </Card>
  );
}
