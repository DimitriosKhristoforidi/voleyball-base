import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { BarChart3, Check, ChevronRight, Ellipsis, LogOut, Moon, Sun } from "lucide-react";
import {
  Avatar,
  Banner,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  IconButton,
  ListRow,
  LoadingState,
  ScreenHeader,
  SectionTitle,
} from "@/components/ui";
import { PageContainer } from "@/components/layout/PageContainer";
import { gameParticipantsService, gamesService } from "@/services/gamesService";
import { calculateParticipantPayments, type CostBreakdown } from "@/lib/payments";
import { formatDateHeadingRu, formatTimeRange } from "@/lib/date";
import { formatMoney, rosterCounts } from "@/lib/roster";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { getStatsUrl } from "@/lib/publicGameUrl";
import type { GameDetail, GameWithVenue, ParticipantWithPlayer } from "@/types/domain";

interface DashboardData {
  upcoming: GameWithVenue[];
  next: GameDetail | null;
  nextBreakdown: CostBreakdown | null;
  unpaid: ParticipantWithPlayer[];
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [upcoming, unpaid] = await Promise.all([
        gamesService.listUpcoming(10),
        gameParticipantsService.listUnpaidUpcoming(),
      ]);
      const next = upcoming[0] ? await gamesService.getDetail(upcoming[0].id) : null;
      setData({
        upcoming,
        next,
        nextBreakdown: next ? calculateParticipantPayments(next) : null,
        unpaid,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (loading) return <LoadingState />;
  if (!data) return <EmptyState title="Нет данных" description={error ?? undefined} />;

  const gameById = new Map(data.upcoming.map((g) => [g.id, g]));
  // listUpcoming already excludes cancelled games; skip their debtors too.
  const unpaid = data.unpaid.filter((p) => gameById.has(p.game_id));
  const later = data.upcoming.slice(1);

  return (
    <PageContainer narrow>
      <ScreenHeader
        title="Главная"
        actions={
          <>
            <StatsLinkButton />
            <MobileAccountMenu />
          </>
        }
      />

      {error && (
        <Banner tone="danger" className="mb-3">
          {error}
        </Banner>
      )}

      {data.next && data.nextBreakdown ? (
        <NextGameCard game={data.next} breakdown={data.nextBreakdown} />
      ) : (
        <EmptyState
          title="Нет запланированных игр"
          description="Создайте игру на вкладке «Игры»"
          icon="🏐"
        />
      )}

      <SectionTitle>Кто должен · {unpaid.length}</SectionTitle>
      {unpaid.length === 0 ? (
        <p className="py-4 text-sm text-muted">Все оплатили предстоящие игры</p>
      ) : (
        <div>
          {unpaid.map((p) => {
            const g = gameById.get(p.game_id);
            return (
              <ListRow
                key={p.id}
                to={`/games/${p.game_id}`}
                leading={<Avatar name={p.player.full_name} />}
                title={p.player.full_name}
                subtitle={`${formatDateHeadingRu(g!.game_date)} · ${g!.venue?.name ?? "игра"}`}
                trailing={<ChevronRight className="size-5 text-muted" />}
              />
            );
          })}
        </div>
      )}

      {later.length > 0 && (
        <>
          <SectionTitle
            action={
              <Link to="/games" className="text-sm font-medium text-muted hover:text-foreground">
                Все игры
              </Link>
            }
          >
            Дальше
          </SectionTitle>
          <div>
            {later.map((g) => (
              <ListRow
                key={g.id}
                to={`/games/${g.id}`}
                title={formatDateHeadingRu(g.game_date)}
                subtitle={[formatTimeRange(g.start_time, g.end_time), g.venue?.name, g.title]
                  .filter(Boolean)
                  .join(" · ")}
                trailing={<ChevronRight className="size-5 text-muted" />}
              />
            ))}
          </div>
        </>
      )}
    </PageContainer>
  );
}

function NextGameCard({ game, breakdown }: { game: GameDetail; breakdown: CostBreakdown }) {
  const counts = rosterCounts(game);
  const currency = game.venue?.currency ?? "KGS";
  const remaining = breakdown.remaining;
  return (
    <Link to={`/games/${game.id}`} className="block transition-[scale] duration-150 active:scale-[0.99]">
      <Card tone="inverted" className="rounded-3xl p-5">
      <div className="text-[13px] font-medium uppercase tracking-wide opacity-70">
        Ближайшая игра
      </div>
      <div className="mt-1 text-[26px] font-bold leading-tight tracking-tight">
        {formatDateHeadingRu(game.game_date)}
      </div>
      <div className="mt-1 text-[15px] opacity-80">
        {[formatTimeRange(game.start_time, game.end_time), game.venue?.name].filter(Boolean).join(" · ")}
      </div>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
        <div className="text-sm opacity-80">
          Идут {counts.expected}
          {game.max_players != null && ` из ${game.max_players}`} · оплатили {counts.paid}/
          {counts.billable}
        </div>
        {remaining != null && remaining > 0 ? (
          <span className="rounded-full bg-money px-3 py-1.5 text-sm font-semibold text-money-foreground">
            ждём {formatMoney(remaining, currency)}
          </span>
        ) : remaining === 0 ? (
          <span className="rounded-full bg-success-soft px-3 py-1.5 text-sm font-semibold text-success-soft-foreground">
            всё собрано
          </span>
        ) : null}
      </div>
      </Card>
    </Link>
  );
}

/** Theme + sign out for phones (the desktop header has them). */
/** Copies the public stats link (for pinning in the group chat). */
function StatsLinkButton() {
  const [copied, setCopied] = useState(false);
  return (
    <IconButton
      label={copied ? "Ссылка на статистику скопирована" : "Скопировать ссылку на статистику"}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(getStatsUrl());
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        } catch {
          window.open(getStatsUrl(), "_blank", "noopener");
        }
      }}
    >
      {copied ? <Check /> : <BarChart3 />}
    </IconButton>
  );
}

function MobileAccountMenu() {
  const { signOut } = useAuth();
  const { theme, toggleTheme } = useTheme();
  return (
    <div className="md:hidden">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton label="Настройки">
            <Ellipsis />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={toggleTheme}>
            {theme === "dark" ? <Sun /> : <Moon />}
            {theme === "dark" ? "Светлая тема" : "Тёмная тема"}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void signOut()}>
            <LogOut />
            Выйти
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
