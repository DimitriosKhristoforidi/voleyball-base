import { Users } from "lucide-react";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { GameDetailSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { useNavigate, useParams } from "react-router-dom";
import {
  Banner,
  Button,
  ConfirmDialog,
  EmptyState,
  Segmented,
  useRevealAfterLoad,
} from "@/components/ui";
import { cn } from "@/lib/utils";
import { PageContainer } from "@/components/layout/PageContainer";
import { AddParticipantsModal } from "@/components/games/AddParticipantsModal";
import { GameFormModal } from "@/components/games/GameFormModal";
import { TeamsBoard } from "@/components/games/TeamsBoard";
import { TelegramPreviewModal } from "@/components/games/TelegramPreviewModal";
import { GameHeader } from "@/components/games/detail/GameHeader";
import { GameMenu } from "@/components/games/detail/GameMenu";
import { useRatingAccess } from "@/lib/useRatingAccess";
import { MoneyCard } from "@/components/games/detail/MoneyCard";
import { RosterList } from "@/components/games/detail/RosterList";
import { GameActionBar } from "@/components/games/detail/GameActionBar";
import { ParticipantSheet } from "@/components/games/detail/ParticipantSheet";
import { gameParticipantsService, gamesService } from "@/services/gamesService";
import { venuesService } from "@/services/venuesService";
import { telegramService } from "@/services/telegramService";
import { paymentQrService } from "@/services/paymentQrService";
import { RoundsPanel } from "@/components/games/RoundsPanel";
import { qk } from "@/queries/keys";
import {
  invalidateGame,
  invalidateRounds,
  useActivePlayers,
  useEffectiveSkills,
  useFreshGame,
  useGameDetail,
  usePatchParticipant,
  setRoundScore,
  useRounds,
  useBoardLink,
  useIssueBoardLink,
  useToggleMember,
} from "@/queries/gameQueries";
import { getPublicGameUrl, getRateGameUrl } from "@/lib/publicGameUrl";
import { ratingWindow } from "@/lib/ratingWindow";
import { todayInBishkek } from "@/lib/date";
import {
  buildChangePreview,
  buildDebtsPreview,
  buildRatingPreview,
  buildReminderPreview,
  buildTeamsPreview,
  debtItems,
} from "@/lib/telegramPreview";
import {
  calculateParticipantPayments,
  defaultBillableForStatus,
  hoursStringToMinutes,
  type ParticipantPayment,
} from "@/lib/payments";
import {
  buildRoster,
  equalShare,
  nextAttendPatch,
  nextPaidPatch,
  rosterCounts,
  type RosterFilter,
} from "@/lib/roster";
import type {
  SkillValues,
  GameInsert,
  GameParticipantUpdate,
  GameDetail,
  ParticipantStatus,
  ParticipantWithPlayer,
  PaymentMethod,
  Venue,
} from "@/types/domain";

const NO_SKILLS: ReadonlyMap<string, SkillValues> = new Map();
// Rows never lock while saving: taps show at once and save in the background.
const NO_PENDING: Set<string> = new Set();

export default function GameDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const ratingAccess = useRatingAccess();

  const client = useQueryClient();
  const gameId = id ?? "";
  const gameQuery = useGameDetail(gameId);
  const game = gameQuery.data ?? null;
  const loading = gameQuery.isPending;
  const reveal = useRevealAfterLoad(loading);
  const activePlayers = useActivePlayers().data ?? [];
  const skillsByPlayer = useEffectiveSkills().data ?? NO_SKILLS;
  const [boardOpen, setBoardOpen] = useState(false);
  const roundsData = useRounds(gameId, { live: !boardOpen }).data;
  const boardToken = useBoardLink(gameId).data ?? null;
  const issueBoardLink = useIssueBoardLink(gameId);
  const rounds = useMemo(() => roundsData ?? [], [roundsData]);
  const playedTeamIds = useMemo(
    () => new Set(rounds.flatMap((r) => [r.team_a_id, r.team_b_id])),
    [rounds],
  );
  const { patch, add, rowErrors } = usePatchParticipant(gameId);
  const toggleMember = useToggleMember(gameId);
  const ensureFresh = useFreshGame(gameId);
  const [error, setError] = useState<string | null>(null);
  const refresh = () => invalidateGame(client, gameId);

  const [addOpen, setAddOpen] = useState(false);
  const [reminderSending, setReminderSending] = useState<
    "text" | "image" | null
  >(null);
  const [removeTarget, setRemoveTarget] =
    useState<ParticipantWithPlayer | null>(null);
  const [preview, setPreview] = useState<null | {
    title: string;
    text: string;
    photo?: { url: string | null };
    run: () => Promise<void>;
  }>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<"players" | "teams" | "rounds">("players");
  const [filter, setFilter] = useState<RosterFilter>("all");
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [teamsSending, setTeamsSending] = useState(false);

  const existingPlayerIds = useMemo(() => {
    return new Set((game?.participants ?? []).map((p) => p.player_id));
  }, [game]);

  const breakdown = useMemo(
    () => (game ? calculateParticipantPayments(game) : null),
    [game],
  );

  const paymentsByParticipantId = useMemo(() => {
    const map = new Map<string, ParticipantPayment>();
    breakdown?.participants.forEach((row) => map.set(row.participant_id, row));
    return map;
  }, [breakdown]);

  const currency = game?.venue?.currency ?? "KGS";

  function patchParticipant(
    pid: string,
    payload: GameParticipantUpdate,
    optimistic?: Partial<ParticipantWithPlayer>,
  ) {
    patch(pid, payload, optimistic ?? (payload as Partial<ParticipantWithPlayer>));
  }

  function handleStatusChange(
    p: ParticipantWithPlayer,
    status: ParticipantStatus,
  ) {
    const is_billable = defaultBillableForStatus(status);
    const waitlisted_at =
      status === "waitlist"
        ? p.status === "waitlist"
          ? p.waitlisted_at
          : new Date().toISOString()
        : null;
    patchParticipant(
      p.id,
      { status, is_billable, waitlisted_at },
      { status, is_billable, waitlisted_at },
    );
  }

  function handleBillableToggle(p: ParticipantWithPlayer, value: boolean) {
    patchParticipant(p.id, { is_billable: value }, { is_billable: value });
  }

  function handlePlayedHoursBlur(p: ParticipantWithPlayer, rawValue: string) {
    const minutes = hoursStringToMinutes(rawValue);
    if (minutes === p.played_minutes) return;
    patchParticipant(p.id, { played_minutes: minutes });
  }

  function handlePlayedResetToFull(p: ParticipantWithPlayer) {
    if (!breakdown?.game_duration_minutes) return;
    const minutes = breakdown.game_duration_minutes;
    patchParticipant(
      p.id,
      { played_minutes: minutes },
      { played_minutes: minutes },
    );
  }

  function handlePaidAmountBlur(p: ParticipantWithPlayer, rawValue: string) {
    const trimmed = rawValue.trim().replace(",", ".");
    const value = trimmed === "" ? null : Number(trimmed);
    if (value != null && !Number.isFinite(value)) return;
    patchParticipant(p.id, { paid_amount: value });
  }

  function handlePaymentMethodChange(
    p: ParticipantWithPlayer,
    method: PaymentMethod | null,
  ) {
    patchParticipant(
      p.id,
      { payment_method: method },
      { payment_method: method },
    );
  }

  function handleToggleHere(p: ParticipantWithPlayer) {
    const next = nextAttendPatch(p);
    patchParticipant(p.id, next, next);
  }

  async function handleTogglePaid(p: ParticipantWithPlayer, owed: number) {
    // The amount is computed here: compute it from server data, not from a
    // cache saved yesterday (instant once the screen has refreshed).
    let row = p;
    let amount = owed;
    try {
      const fresh = await ensureFresh();
      if (fresh) {
        row = fresh.participants.find((x) => x.id === p.id) ?? p;
        amount =
          calculateParticipantPayments(fresh).participants.find((r) => r.participant_id === p.id)
            ?.owed_amount ?? owed;
      }
    } catch {
      /* offline: the write below fails and shows its own error */
    }
    const next = nextPaidPatch(row, amount);
    patchParticipant(p.id, next, next);
  }

  async function openEdit() {
    try {
      setVenues(await client.fetchQuery({ queryKey: qk.venues, queryFn: () => venuesService.list() }));
    } catch {
      /* the form still works without the venue list */
    }
    setEditOpen(true);
  }

  async function handleEditSubmit(payload: GameInsert) {
    if (!game) return;
    const before = game;
    await gamesService.update(game.id, payload);
    await refresh(); // also marks the lists and the home screen stale
    // The pinned message updates itself; a real change in date/time/place
    // may deserve a notification — the admin decides.
    if (before.tg_message_id == null) return;
    const venueName = (id: string | null | undefined) =>
      id ? (venues.find((v) => v.id === id)?.name ?? (id === before.venue_id ? before.venue?.name : null) ?? null) : null;
    const text = buildChangePreview(
      {
        game_date: payload.game_date,
        start_time: payload.start_time ?? null,
        end_time: payload.end_time ?? null,
        venue: venueName(payload.venue_id),
        cancelled: payload.status === "cancelled",
      },
      {
        game_date: before.game_date,
        start_time: before.start_time,
        end_time: before.end_time,
        venue: before.venue?.name ?? null,
        cancelled: before.status === "cancelled",
      },
    );
    if (!text) return;
    setPreview({
      title: "Сообщить в чат?",
      text,
      run: async () => {
        setTeamsSending(true);
        setError(null);
        try {
          await telegramService.sendChange(before.id, {
            game_date: before.game_date,
            start_time: before.start_time,
            end_time: before.end_time,
            venue_id: before.venue_id,
            status: before.status,
          });
          setPreview(null);
          setNotice("Изменения отправлены в чат");
        } catch (err) {
          setError(err instanceof Error ? err.message : "Не удалось отправить изменения");
        } finally {
          setTeamsSending(false);
        }
      },
    });
  }

  async function handleDeleteGame() {
    if (!game) return;
    await gamesService.remove(game.id);
    client.removeQueries({ queryKey: qk.game(game.id) });
    void client.invalidateQueries({ queryKey: qk.all.games, refetchType: "none" });
    void client.invalidateQueries({ queryKey: qk.dashboard, refetchType: "none" });
    navigate("/games");
  }

  async function copyPublicLink() {
    if (!game) return;
    try {
      await navigator.clipboard.writeText(getPublicGameUrl(game.id));
      setNotice("Ссылка для игроков скопирована");
      window.setTimeout(() => setNotice(null), 2000);
    } catch {
      setError("Не удалось скопировать ссылку");
    }
  }

  // The rows show at once; the insert goes in the background.
  async function handleAddPlayers(playerIds: string[]) {
    const byId = new Map(activePlayers.map((p) => [p.id, p]));
    const players = playerIds.flatMap((pid) => byId.get(pid) ?? []);
    void add(players, "invited").catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Не удалось добавить игроков");
    });
  }

  // The row goes at once; a failed delete puts it back and shows the error.
  async function handleRemove(p: ParticipantWithPlayer) {
    const key = qk.game(gameId);
    const before = client.getQueryData<GameDetail | null>(key);
    client.setQueryData<GameDetail | null>(key, (g) =>
      g ? { ...g, participants: g.participants.filter((x) => x.id !== p.id) } : g,
    );
    try {
      await gameParticipantsService.remove(p.id);
    } catch (err) {
      client.setQueryData(key, before);
      setError(err instanceof Error ? err.message : "Не удалось убрать игрока");
      return;
    }
    void refresh();
  }

  async function handleSendTelegramReminder(withImage: boolean) {
    if (!game) return;
    setReminderSending(withImage ? "image" : "text");
    setError(null);
    try {
      const res = await telegramService.sendGameReminder(game.id, withImage);
      setPreview(null);
      if (res.pinned === false) {
        setNotice(
          "Отправлено, но закрепить не вышло: сделайте бота админом группы с правами «Закреплять сообщения» и «Удалять сообщения»",
        );
      }
      void refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Не удалось отправить напоминание",
      );
    } finally {
      setReminderSending(null);
    }
  }

  async function handleSendTeams(teamIds: string[]) {
    if (!game) return;
    setTeamsSending(true);
    setError(null);
    setNotice(null);
    try {
      await telegramService.sendGameTeams(game.id, teamIds);
      setPreview(null);
      setNotice("Составы отправлены в Telegram");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Не удалось отправить составы",
      );
    } finally {
      setTeamsSending(false);
    }
  }

  async function openReminderPreview(withImage: boolean) {
    if (!game) return;
    let photo: { url: string | null } | undefined;
    if (withImage) {
      try {
        photo = { url: (await paymentQrService.getMine())?.url ?? null };
      } catch (err) {
        setError(err instanceof Error ? err.message : "Не удалось загрузить ваш QR-код");
        return;
      }
    }
    setPreview({
      title: withImage ? "Напоминание с QR" : "Напоминание без QR",
      text: buildReminderPreview(game, withImage),
      photo,
      run: () => handleSendTelegramReminder(withImage),
    });
  }

  async function handleSendRatingInvite() {
    if (!game) return;
    setTeamsSending(true);
    setError(null);
    try {
      await telegramService.sendRatingInvite(game.id);
      setPreview(null);
      setNotice("Ссылка на оценку отправлена в Telegram");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось отправить ссылку на оценку");
    } finally {
      setTeamsSending(false);
    }
  }

  function openRatingPreview() {
    if (!game) return;
    setPreview({
      title: "Позвать оценить",
      text: buildRatingPreview(game),
      run: handleSendRatingInvite,
    });
  }

  function openDebtsPreview() {
    if (!game) return;
    const items = debtItems(game);
    if (items.length === 0) {
      setNotice("Все оплатили — напоминать некому");
      window.setTimeout(() => setNotice(null), 2000);
      return;
    }
    setPreview({
      title: "Напомнить об оплате",
      text: buildDebtsPreview(items),
      run: async () => {
        setTeamsSending(true);
        setError(null);
        try {
          await telegramService.sendDebts(
            items.map(({ participant_id, amount }) => ({ participant_id, amount })),
          );
          setPreview(null);
          setNotice("Напоминание об оплате отправлено");
        } catch (err) {
          setError(err instanceof Error ? err.message : "Не удалось отправить напоминание");
        } finally {
          setTeamsSending(false);
        }
      },
    });
  }

  async function copyText(text: string, done: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(done);
      window.setTimeout(() => setNotice(null), 2000);
    } catch {
      setError("Не удалось скопировать ссылку");
    }
  }

  function openTeamsPreview(teamIds: string[]) {
    if (!game) return;
    setPreview({
      title: "Составы команд",
      text: buildTeamsPreview(game, teamIds),
      run: () => handleSendTeams(teamIds),
    });
  }

  if (loading) {
    return (
      <PageContainer narrow className="flex min-h-[calc(100dvh-2rem)] flex-col">
        <GameDetailSkeleton onBack={() => navigate("/games")} tab={tab} onTab={setTab} />
      </PageContainer>
    );
  }
  if (!game || !breakdown) {
    return (
      <EmptyState
        title="Игра не найдена"
        description={gameQuery.error instanceof Error ? gameQuery.error.message : undefined}
        action={<Button onClick={() => navigate("/games")}>К списку игр</Button>}
      />
    );
  }

  const cancelled = game.status === "cancelled";
  const window_ = ratingWindow(game, todayInBishkek());
  const ratingBlockedReason =
    window_ === "cancelled"
      ? "игра отменена"
      : window_ === "not_yet"
        ? "откроется в день игры"
        : window_ === "closed"
          ? "оценка уже закрыта"
          : !game.participants.some((p) => p.status === "attended")
            ? "сначала отметьте пришедших"
            : null;
  const counts = rosterCounts(game);
  const rows = buildRoster(game, breakdown, filter);
  const sheetParticipant = game.participants.find((p) => p.id === sheetId) ?? null;

  return (
    <PageContainer narrow className="flex min-h-[calc(100dvh-2rem)] flex-col">
      <GameHeader
        game={game}
        onBack={() => navigate("/games")}
        menu={
          <GameMenu
            game={game}
            breakdown={breakdown}
            disabled={cancelled}
            onEdit={() => void openEdit()}
            onCopyLink={() => void copyPublicLink()}
            onDelete={() => setDeleteOpen(true)}
            ratingBlockedReason={ratingBlockedReason}
            onRatingInvite={openRatingPreview}
            onDebts={openDebtsPreview}
            onCopyRateLink={() => void copyText(getRateGameUrl(game.id), "Ссылка на оценку скопирована")}
            onOpenRatingLog={ratingAccess?.can_view ? () => navigate(`/ratings/${game.id}`) : undefined}
          />
        }
      />

      {cancelled && (
        <Banner tone="danger" className="mt-4 font-medium">
          Игра отменена — напоминания и отправка составов недоступны.
        </Banner>
      )}
      {error && (
        <Banner tone="danger" className="mt-4">
          {error}
        </Banner>
      )}
      {notice && (
        <Banner tone="success" className="mt-4">
          {notice}
        </Banner>
      )}

      <div className={cn("mt-4", reveal && "anim-enter")}>
        <MoneyCard
          game={game}
          breakdown={breakdown}
          counts={counts}
          share={equalShare(breakdown)}
          onSetCost={() => void openEdit()}
        />
      </div>

      <Segmented
        label="Раздел игры"
        className="mt-5"
        value={tab}
        onChange={setTab}
        options={[
          { value: "players", label: `Игроки · ${counts.expected}` },
          { value: "teams", label: `Команды · ${game.teams.length}` },
          { value: "rounds", label: `Партии · ${rounds.filter((r) => r.status === "finished").length}` },
        ]}
      />

      <div className={cn("mt-4 flex flex-1 flex-col", reveal && "anim-enter")}>
        {tab === "teams" ? (
          <TeamsBoard
            gameId={game.id}
            teams={game.teams}
            participants={game.participants}
            playedTeamIds={playedTeamIds}
            onToggleMember={toggleMember}
            onChanged={refresh}
            onSendTeams={cancelled ? undefined : openTeamsPreview}
            teamsSending={teamsSending}
            skillsByPlayer={skillsByPlayer}
          />
        ) : tab === "rounds" ? (
          <RoundsPanel
            gameId={game.id}
            teams={game.teams}
            participants={game.participants}
            rounds={rounds}
            onChanged={() => invalidateRounds(client, gameId)}
            onScore={(roundId, a, b) => setRoundScore(client, gameId, roundId, a, b)}
            boardLink={cancelled ? undefined : { token: boardToken, issue: issueBoardLink }}
            onBoardOpenChange={setBoardOpen}
          />
        ) : game.participants.length === 0 ? (
          <EmptyState
            title="Участников пока нет"
            description="Добавьте игроков из списка"
            icon={Users}
            action={<Button onClick={() => setAddOpen(true)}>Добавить игроков</Button>}
          />
        ) : (
          <RosterList
            rows={rows}
            filter={filter}
            onFilter={setFilter}
            counts={counts}
            pendingIds={NO_PENDING}
            rowErrors={rowErrors}
            onToggleHere={handleToggleHere}
            onTogglePaid={handleTogglePaid}
            onOpen={(p) => setSheetId(p.id)}
          />
        )}
      </div>

      {/* Teams and rounds have their own «в чат» actions: one bar per tab. */}
      {tab === "players" && (
        <GameActionBar
          reminderDisabled={cancelled}
          reminderPending={reminderSending !== null}
          onReminder={(withImage) => void openReminderPreview(withImage)}
          onAdd={() => setAddOpen(true)}
        />
      )}

      <ParticipantSheet
        participant={sheetParticipant}
        payment={sheetParticipant ? paymentsByParticipantId.get(sheetParticipant.id) : undefined}
        currency={currency}
        gameDurationMinutes={breakdown.game_duration_minutes}
        pending={false}
        onOpenChange={(open) => !open && setSheetId(null)}
        onStatus={(s) => sheetParticipant && handleStatusChange(sheetParticipant, s)}
        onBillable={(v) => sheetParticipant && handleBillableToggle(sheetParticipant, v)}
        onHoursBlur={(raw) => sheetParticipant && handlePlayedHoursBlur(sheetParticipant, raw)}
        onFullTime={() => sheetParticipant && handlePlayedResetToFull(sheetParticipant)}
        onAmountBlur={(raw) => sheetParticipant && handlePaidAmountBlur(sheetParticipant, raw)}
        onMethod={(m) => sheetParticipant && handlePaymentMethodChange(sheetParticipant, m)}
        onRemove={() => {
          setRemoveTarget(sheetParticipant);
          setSheetId(null);
        }}
      />

      <AddParticipantsModal
        isOpen={addOpen}
        allActivePlayers={activePlayers}
        existingPlayerIds={existingPlayerIds}
        onClose={() => setAddOpen(false)}
        onSubmit={handleAddPlayers}
      />

      <GameFormModal
        isOpen={editOpen}
        initialValue={game}
        venues={venues}
        onClose={() => setEditOpen(false)}
        onSubmit={handleEditSubmit}
      />

      <ConfirmDialog
        isOpen={deleteOpen}
        title="Удалить игру?"
        description="Игра и все её участники будут удалены."
        destructive
        confirmLabel="Удалить"
        onConfirm={handleDeleteGame}
        onClose={() => setDeleteOpen(false)}
      />

      <ConfirmDialog
        isOpen={removeTarget != null}
        title="Убрать участника из игры?"
        description={
          removeTarget
            ? `${removeTarget.player.full_name}. Отметка о приходе и оплата по этой игре тоже пропадут.`
            : undefined
        }
        destructive
        confirmLabel="Убрать"
        onConfirm={async () => {
          if (removeTarget) await handleRemove(removeTarget);
        }}
        onClose={() => setRemoveTarget(null)}
      />

      <TelegramPreviewModal
        isOpen={preview != null}
        title={preview?.title ?? "Telegram"}
        text={preview?.text ?? ""}
        photo={preview?.photo}
        pending={reminderSending !== null || teamsSending}
        onClose={() => setPreview(null)}
        onConfirm={() => {
          if (preview) void preview.run();
        }}
      />
    </PageContainer>
  );
}
