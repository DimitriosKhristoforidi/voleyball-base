import { useCallback, useEffect, useState } from "react";
import { DashboardSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { Link, useNavigate } from "react-router-dom";
import { BarChart3, Check, ChevronRight, Ellipsis, LogOut, Moon, QrCode, Sun, Volleyball } from "lucide-react";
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
  ScreenHeader,
  SectionTitle,
} from "@/components/ui";
import { PageContainer } from "@/components/layout/PageContainer";
import { gameParticipantsService, gamesService } from "@/services/gamesService";
import { telegramService } from "@/services/telegramService";
import { playersService } from "@/services/playersService";
import { receiptsService } from "@/services/receiptsService";
import { TelegramPreviewModal } from "@/components/games/TelegramPreviewModal";
import { buildDebtsPreview, debtItems, type DebtItem } from "@/lib/telegramPreview";
import { calculateParticipantPayments, type CostBreakdown } from "@/lib/payments";
import { formatDateHeadingRu, formatTimeOrTbd } from "@/lib/date";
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
  newcomers: number;
  receipts: number;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [debts, setDebts] = useState<DebtItem[] | null>(null);
  const [debtsBusy, setDebtsBusy] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [upcoming, unpaid, players, receipts] = await Promise.all([
        gamesService.listUpcoming(10),
        gameParticipantsService.listUnpaidUpcoming(),
        playersService.list().catch(() => []),
        receiptsService.countForReview().catch(() => 0),
      ]);
      const next = upcoming[0] ? await gamesService.getDetail(upcoming[0].id) : null;
      setData({
        upcoming,
        next,
        nextBreakdown: next ? calculateParticipantPayments(next) : null,
        unpaid,
        newcomers: players.filter((p) => p.pending_review).length,
        receipts,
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

  async function openDebts(ids: Set<string>, gameIds: string[]) {
    setDebtsBusy(true);
    setError(null);
    try {
      const details = await Promise.all(gameIds.map((id) => gamesService.getDetail(id)));
      const items = details
        .flatMap((g) => (g ? debtItems(g) : []))
        .filter((d) => ids.has(d.participant_id));
      if (items.length === 0) setNotice("Сумм к оплате пока нет — проверьте стоимость игры");
      else setDebts(items);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось посчитать долги");
    } finally {
      setDebtsBusy(false);
    }
  }

  async function sendDebts() {
    if (!debts) return;
    setDebtsBusy(true);
    setError(null);
    try {
      await telegramService.sendDebts(
        debts.map(({ participant_id, amount }) => ({ participant_id, amount })),
      );
      setDebts(null);
      setNotice("Напоминание об оплате отправлено");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось отправить напоминание");
    } finally {
      setDebtsBusy(false);
    }
  }

  if (loading) return <DashboardSkeleton />;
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
      {data.newcomers > 0 && (
        <Link
          to="/players"
          className="mb-3 flex items-center justify-between gap-3 rounded-2xl bg-surface-secondary px-4 py-3 text-sm"
        >
          <span>
            <b>Новые из Telegram: {data.newcomers}</b>
            <span className="block text-muted">Бот добавил тех, кто нажал «Иду». Проверьте, нет ли дублей</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-muted" />
        </Link>
      )}
      {data.receipts > 0 && (
        <Link
          to="/receipts"
          className="mb-3 flex items-center justify-between gap-3 rounded-2xl bg-surface-secondary px-4 py-3 text-sm"
        >
          <span>
            <b>Чеки на проверку: {data.receipts}</b>
            <span className="block text-muted">Бот не смог сам отметить оплату по этим чекам</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-muted" />
        </Link>
      )}
      {notice && (
        <Banner tone="success" className="mb-3">
          {notice}
        </Banner>
      )}

      {data.next && data.nextBreakdown ? (
        <NextGameCard game={data.next} breakdown={data.nextBreakdown} />
      ) : (
        <EmptyState
          title="Нет запланированных игр"
          description="Создайте игру на вкладке «Игры»"
          icon={Volleyball}
        />
      )}

      <SectionTitle
        action={
          unpaid.length > 0 && (
            <button
              type="button"
              disabled={debtsBusy}
              onClick={() =>
                void openDebts(
                  new Set(unpaid.map((p) => p.id)),
                  [...new Set(unpaid.map((p) => p.game_id))],
                )
              }
              className="text-sm font-medium text-muted hover:text-foreground disabled:opacity-50"
            >
              Напомнить
            </button>
          )
        }
      >
        Кто должен · {unpaid.length}
      </SectionTitle>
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
                subtitle={[formatTimeOrTbd(g.start_time, g.end_time), g.venue?.name, g.title]
                  .filter(Boolean)
                  .join(" · ")}
                trailing={<ChevronRight className="size-5 text-muted" />}
              />
            ))}
          </div>
        </>
      )}
      <TelegramPreviewModal
        isOpen={debts != null}
        title="Напомнить об оплате"
        text={debts ? buildDebtsPreview(debts) : ""}
        pending={debtsBusy}
        onClose={() => setDebts(null)}
        onConfirm={() => void sendDebts()}
      />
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
        {[formatTimeOrTbd(game.start_time, game.end_time), game.venue?.name].filter(Boolean).join(" · ")}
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
  const navigate = useNavigate();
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
          <DropdownMenuItem onSelect={() => navigate("/qr")}>
            <QrCode />
            Мой QR-код
          </DropdownMenuItem>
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
