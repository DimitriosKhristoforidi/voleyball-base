import { useMemo, useState } from "react";
import { useDashboard } from "@/queries/listQueries";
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
  useRevealAfterLoad,
} from "@/components/ui";
import { PageContainer } from "@/components/layout/PageContainer";
import { gamesService } from "@/services/gamesService";
import { telegramService } from "@/services/telegramService";
import { TelegramPreviewModal } from "@/components/games/TelegramPreviewModal";
import { buildDebtsPreview, debtItems, type DebtItem } from "@/lib/telegramPreview";
import { calculateParticipantPayments, type CostBreakdown } from "@/lib/payments";
import { formatDateHeadingRu, formatDateShortRu, formatTimeOrTbd } from "@/lib/date";
import { plural } from "@/lib/plural";
import { groupDebtsByPlayer, type DebtAmounts, type PlayerDebt } from "@/lib/debts";
import { formatMoney, moneyState, rosterCounts } from "@/lib/roster";
import { useAuth } from "@/lib/auth";
import { useTheme } from "@/lib/theme";
import { getStatsUrl } from "@/lib/publicGameUrl";
import type { GameDetail, GameWithVenue, UnpaidParticipant } from "@/types/domain";

interface DashboardData {
  upcoming: GameWithVenue[];
  next: GameDetail | null;
  nextBreakdown: CostBreakdown | null;
  unpaid: UnpaidParticipant[];
  debtAmounts: DebtAmounts;
  newcomers: number;
  receipts: number;
}

export default function DashboardPage() {
  const dashboard = useDashboard();
  const raw = dashboard.data;
  const data = useMemo<DashboardData | null>(
    () =>
      raw
        ? { ...raw, nextBreakdown: raw.next ? calculateParticipantPayments(raw.next) : null }
        : null,
    [raw],
  );
  const loading = dashboard.isPending;
  const reveal = useRevealAfterLoad(loading);
  const [error, setError] = useState<string | null>(null);
  const loadError = dashboard.error instanceof Error ? dashboard.error.message : null;
  const [notice, setNotice] = useState<string | null>(null);
  const [debts, setDebts] = useState<DebtItem[] | null>(null);
  const [debtsBusy, setDebtsBusy] = useState(false);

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

  const header = (
    <ScreenHeader
      title="Главная"
      actions={
        <>
          <StatsLinkButton />
          <MobileAccountMenu />
        </>
      }
    />
  );

  if (loading) {
    return (
      <PageContainer narrow>
        {header}
        <DashboardSkeleton />
      </PageContainer>
    );
  }
  if (!data) {
    return (
      <PageContainer narrow>
        {header}
        <EmptyState title="Нет данных" description={error ?? loadError ?? undefined} />
      </PageContainer>
    );
  }

  // Games from today back (a future game is not owed yet), one line per player.
  const unpaid = data.unpaid;
  const owers = groupDebtsByPlayer(unpaid, data.debtAmounts);
  const later = data.upcoming.slice(1);

  return (
    <PageContainer narrow>
      {header}
      <div className={reveal ? "anim-enter" : undefined}>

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
                className="-mr-3 -my-3 inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-muted hover:text-foreground disabled:opacity-50"
              >
                Напомнить
              </button>
            )
          }
        >
          Кто должен · {owers.length}
        </SectionTitle>
        {owers.length === 0 ? (
          <p className="py-4 text-sm text-muted">Все оплатили</p>
        ) : (
          <div>
            {owers.map((d) => (
              <DebtRow key={d.player.id} debt={d} />
            ))}
          </div>
        )}

        {later.length > 0 && (
          <>
            <SectionTitle
              action={
                <Link
                  to="/games"
                  className="-mr-3 -my-3 inline-flex min-h-11 items-center rounded-full px-3 text-sm font-medium text-muted hover:text-foreground"
                >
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
      </div>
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

/** One player in «Кто должен»: the game, or how many games, and the sum. */
function DebtRow({ debt }: { debt: PlayerDebt }) {
  const one = debt.rows.length === 1 ? debt.rows[0] : null;
  const currency = "KGS";
  const sum =
    debt.total > 0
      ? `${formatMoney(debt.total, currency)}${debt.unknown ? " +" : ""}`
      : debt.unknown
        ? "сумма не задана"
        : null;
  return (
    <ListRow
      // Several games: the player card lists them all.
      to={one ? `/games/${one.game_id}` : `/players/${debt.player.id}`}
      leading={<Avatar name={debt.player.full_name} />}
      title={debt.player.full_name}
      subtitle={
        one
          ? `${formatDateHeadingRu(one.game.game_date)} · ${one.game.venue?.name ?? "игра"}`
          : `${debt.rows.length} ${plural(debt.rows.length, "игра", "игры", "игр")}: ${debt.rows
              .map((r) => formatDateShortRu(r.game.game_date))
              .join(", ")}`
      }
      trailing={
        <span className="flex items-center gap-1">
          {sum && (
            <span className={debt.total > 0 ? "text-sm font-semibold tabular-nums" : "text-xs text-muted"}>{sum}</span>
          )}
          <ChevronRight className="size-5 text-muted" />
        </span>
      }
    />
  );
}

function NextGameCard({ game, breakdown }: { game: GameDetail; breakdown: CostBreakdown }) {
  const counts = rosterCounts(game);
  const currency = game.venue?.currency ?? "KGS";
  // Without a cost or an end time nobody owes anything yet: no «ждём».
  const remaining = moneyState(breakdown) === "ok" ? breakdown.remaining : null;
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
          {game.max_players != null && ` из ${game.max_players}`} · оплатили {counts.paid} из{" "}
          {counts.billable}
        </div>
        {counts.billable === 0 ? null : remaining != null && remaining > 0 ? (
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
