import { Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GameDetailSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { useNavigate, useParams } from "react-router-dom";
import {
  Banner,
  Button,
  ConfirmDialog,
  EmptyState,
  Segmented,
} from "@/components/ui";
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
import { playersService } from "@/services/playersService";
import { venuesService } from "@/services/venuesService";
import { telegramService } from "@/services/telegramService";
import { paymentQrService } from "@/services/paymentQrService";
import { roundsService } from "@/services/roundsService";
import { RoundsPanel } from "@/components/games/RoundsPanel";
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
  GameRound,
  EffectiveSkillsRow,
  SkillValues,
  GameDetail,
  GameInsert,
  GameParticipantUpdate,
  ParticipantStatus,
  ParticipantWithPlayer,
  PaymentMethod,
  Player,
  Venue,
} from "@/types/domain";

export default function GameDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const ratingAccess = useRatingAccess();

  const [game, setGame] = useState<GameDetail | null>(null);
  const [activePlayers, setActivePlayers] = useState<Player[]>([]);
  const [skillsByPlayer, setSkillsByPlayer] = useState<Map<string, SkillValues>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [addOpen, setAddOpen] = useState(false);
  const [reminderSending, setReminderSending] = useState<
    "text" | "image" | null
  >(null);
  const [removeTarget, setRemoveTarget] =
    useState<ParticipantWithPlayer | null>(null);
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const [rowErrors, setRowErrors] = useState<
    Record<string, { message: string; retry: () => void }>
  >({});
  const [preview, setPreview] = useState<null | {
    title: string;
    text: string;
    photo?: { url: string | null };
    run: () => Promise<void>;
  }>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<"players" | "rounds">("players");
  const [rounds, setRounds] = useState<GameRound[]>([]);
  const [filter, setFilter] = useState<RosterFilter>("all");
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [teamsSending, setTeamsSending] = useState(false);
  const loadedId = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    if (!id) return;
    const first = loadedId.current !== id;
    if (first) {
      setLoading(true);
      setError(null);
    }
    try {
      const [detail, players, effective, gameRounds] = await Promise.all([
        gamesService.getDetail(id),
        playersService.list({ onlyActive: true }),
        playersService.listEffectiveSkills().catch(() => [] as EffectiveSkillsRow[]),
        // Rounds are extra: an old server without them still opens the game.
        roundsService.listByGame(id).catch(() => [] as GameRound[]),
      ]);
      setRounds(gameRounds);
      setSkillsByPlayer(new Map(effective.map((r) => [r.player_id, r.skills])));
      if (!detail) {
        setError("Игра не найдена");
        setGame(null);
      } else {
        setGame(detail);
        loadedId.current = id;
      }
      setActivePlayers(players);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки");
    } finally {
      if (first) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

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

  async function patchParticipant(
    pid: string,
    payload: GameParticipantUpdate,
    optimistic?: Partial<ParticipantWithPlayer>,
  ) {
    setPendingIds((current) => new Set(current).add(pid));
    setRowErrors((current) => {
      if (!current[pid]) return current;
      const next = { ...current };
      delete next[pid];
      return next;
    });
    if (optimistic && game) {
      setGame({
        ...game,
        participants: game.participants.map((p) =>
          p.id === pid ? { ...p, ...optimistic } : p,
        ),
      });
    }
    try {
      await gameParticipantsService.update(pid, payload);
      await refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Ошибка обновления";
      setRowErrors((current) => ({
        ...current,
        [pid]: {
          message,
          retry: () => {
            void patchParticipant(pid, payload, optimistic);
          },
        },
      }));
      await refresh();
    } finally {
      setPendingIds((current) => {
        const next = new Set(current);
        next.delete(pid);
        return next;
      });
    }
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
    void patchParticipant(
      p.id,
      { status, is_billable, waitlisted_at },
      { status, is_billable, waitlisted_at },
    );
  }

  function handleBillableToggle(p: ParticipantWithPlayer, value: boolean) {
    void patchParticipant(p.id, { is_billable: value }, { is_billable: value });
  }

  function handlePlayedHoursBlur(p: ParticipantWithPlayer, rawValue: string) {
    const minutes = hoursStringToMinutes(rawValue);
    if (minutes === p.played_minutes) return;
    void patchParticipant(p.id, { played_minutes: minutes });
  }

  function handlePlayedResetToFull(p: ParticipantWithPlayer) {
    if (!breakdown?.game_duration_minutes) return;
    const minutes = breakdown.game_duration_minutes;
    void patchParticipant(
      p.id,
      { played_minutes: minutes },
      { played_minutes: minutes },
    );
  }

  function handlePaidAmountBlur(p: ParticipantWithPlayer, rawValue: string) {
    const trimmed = rawValue.trim().replace(",", ".");
    const value = trimmed === "" ? null : Number(trimmed);
    if (value != null && !Number.isFinite(value)) return;
    void patchParticipant(p.id, { paid_amount: value });
  }

  function handlePaymentMethodChange(
    p: ParticipantWithPlayer,
    method: PaymentMethod | null,
  ) {
    void patchParticipant(
      p.id,
      { payment_method: method },
      { payment_method: method },
    );
  }

  function handleToggleHere(p: ParticipantWithPlayer) {
    if (pendingIds.has(p.id)) return;
    const patch = nextAttendPatch(p);
    void patchParticipant(p.id, patch, patch);
  }

  function handleTogglePaid(p: ParticipantWithPlayer, owed: number) {
    if (pendingIds.has(p.id)) return;
    const patch = nextPaidPatch(p, owed);
    void patchParticipant(p.id, patch, patch);
  }

  async function openEdit() {
    try {
      setVenues(await venuesService.list());
    } catch {
      /* the form still works without the venue list */
    }
    setEditOpen(true);
  }

  async function handleEditSubmit(payload: GameInsert) {
    if (!game) return;
    const before = game;
    await gamesService.update(game.id, payload);
    await refresh();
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

  async function handleAddPlayers(playerIds: string[]) {
    if (!id) return;
    await gameParticipantsService.addMany(id, playerIds, "invited");
    await refresh();
  }

  async function handleRemove(p: ParticipantWithPlayer) {
    await gameParticipantsService.remove(p.id);
    await refresh();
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
      await refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Не удалось отправить напоминание",
      );
    } finally {
      setReminderSending(null);
    }
  }

  async function handleSendTeams() {
    if (!game) return;
    setTeamsSending(true);
    setError(null);
    setNotice(null);
    try {
      await telegramService.sendGameTeams(game.id);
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

  function openTeamsPreview() {
    if (!game) return;
    setPreview({
      title: "Составы команд",
      text: buildTeamsPreview(game),
      run: handleSendTeams,
    });
  }

  if (loading) return <GameDetailSkeleton />;
  if (!game || !breakdown) {
    return (
      <EmptyState
        title="Игра не найдена"
        description={error ?? undefined}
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
            onReminder={(withImage) => void openReminderPreview(withImage)}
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

      <div className="mt-4">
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
          { value: "rounds", label: `Партии · ${rounds.filter((r) => r.status === "finished").length}` },
        ]}
      />

      <div className="mt-4 flex-1">
        {tab === "rounds" ? (
          <>
            <TeamsBoard
              gameId={game.id}
              teams={game.teams}
              participants={game.participants}
              onChanged={refresh}
              onSendTeams={cancelled ? undefined : openTeamsPreview}
              teamsSending={teamsSending}
              skillsByPlayer={skillsByPlayer}
            />
            <RoundsPanel
              gameId={game.id}
              teams={game.teams}
              participants={game.participants}
              rounds={rounds}
              onChanged={refresh}
            />
          </>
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
            pendingIds={pendingIds}
            rowErrors={rowErrors}
            onToggleHere={handleToggleHere}
            onTogglePaid={handleTogglePaid}
            onOpen={(p) => setSheetId(p.id)}
          />
        )}
      </div>

      <GameActionBar
        reminderDisabled={cancelled}
        reminderPending={reminderSending !== null}
        onReminder={(withImage) => void openReminderPreview(withImage)}
        onAdd={() => setAddOpen(true)}
      />

      <ParticipantSheet
        participant={sheetParticipant}
        payment={sheetParticipant ? paymentsByParticipantId.get(sheetParticipant.id) : undefined}
        currency={currency}
        gameDurationMinutes={breakdown.game_duration_minutes}
        pending={sheetParticipant ? pendingIds.has(sheetParticipant.id) : false}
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
