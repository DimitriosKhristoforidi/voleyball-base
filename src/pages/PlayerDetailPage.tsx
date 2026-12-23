import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { afterMerge, invalidatePlayers, patchPlayerInGames, useEffectiveRows, usePlayer } from "@/queries/listQueries";
import { qk } from "@/queries/keys";
import { PlayerDetailSkeleton, PlayerStatsSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { usePublicPlayer } from "@/queries/publicQueries";
import { PlayerGrowth, PlayerSkills, PlayerTiles } from "@/components/players/PublicPlayerView";
import { useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, ExternalLink, Pencil } from "lucide-react";
import {
  Avatar,
  Banner,
  Button,
  ButtonStack,
  Card,
  ConfirmDialog,
  EmptyState,
  IconButton,
  Rating,
  SectionTitle,
  Skeleton,
  useRevealAfterLoad,
} from "@/components/ui";
import { PageContainer } from "@/components/layout/PageContainer";
import { PositionChips } from "@/components/players/PositionChips";
import { PlayerDebts } from "@/components/players/PlayerDebts";
import { SkillRadar } from "@/components/players/SkillRadar";
import { PlayerFormModal } from "@/components/players/PlayerFormModal";
import { MergePlayerModal } from "@/components/players/MergePlayerModal";
import { playersService } from "@/services/playersService";
import { telegramHref } from "@/lib/players";
import { cn } from "@/lib/utils";
import {
  PLAYER_SKILL_FIELDS,
  PLAYER_SKILL_LABEL_ALL,
  PLAYER_SKILL_MAX,
  PLAYER_SKILL_RADAR_ORDER,
  PLAYER_VOLLEY_SKILL_FIELDS,
  playerSkillAverage,
  type PlayerSkillField,
  type EffectiveSkillsRow,
  type Player,
  type PlayerInsert,
  type SkillValues,
} from "@/types/domain";
import { formatDecimal } from "@/lib/number";

export default function PlayerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const client = useQueryClient();
  const playerQuery = usePlayer(id ?? "");
  const player: Player | null = playerQuery.data ?? null;
  const loading = playerQuery.isPending;
  const reveal = useRevealAfterLoad(loading);
  const [error, setError] = useState<string | null>(null);
  const loadError =
    playerQuery.error instanceof Error
      ? playerQuery.error.message
      : playerQuery.isSuccess && !player
        ? "Игрок не найден"
        : null;
  const effectiveRows = useEffectiveRows().data;
  const effective: EffectiveSkillsRow | null =
    effectiveRows?.find((r) => r.player_id === id) ?? null;
  // The same stats the players see (attendance, rounds, growth, skills vs the
  // group), so the admin does not leave the admin shell. null: not in public
  // stats (e.g. a newcomer from Telegram before review).
  const statsQuery = usePublicPlayer(id ?? "");
  const stats = statsQuery.data ?? null;
  const refresh = () => invalidatePlayers(client);
  const [editOpen, setEditOpen] = useState(false);
  const [activeAsk, setActiveAsk] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);

  async function handleSubmit(payload: PlayerInsert) {
    if (!player) return;
    patchPlayerInGames(client, await playersService.update(player.id, payload));
    await refresh();
  }

  async function confirmNewcomer() {
    if (!player) return;
    setReviewBusy(true);
    try {
      client.setQueryData(qk.player(player.id), await playersService.markReviewed(player.id));
      void refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить");
    } finally {
      setReviewBusy(false);
    }
  }

  async function toggleActive() {
    if (!player) return;
    patchPlayerInGames(client, await playersService.setActive(player.id, !player.is_active));
    await refresh();
  }

  if (loading) {
    return (
      <PageContainer narrow>
        <div className="flex items-center justify-between">
          <IconButton label="Назад" onClick={() => navigate("/players")}>
            <ChevronLeft className="size-5" />
          </IconButton>
          <Skeleton className="size-11 rounded-full" />
        </div>
        <PlayerDetailSkeleton />
      </PageContainer>
    );
  }
  if (!player) {
    return (
      <EmptyState
        title="Игрок не найден"
        description={error ?? loadError ?? undefined}
        action={<Button onClick={() => navigate("/players")}>К списку игроков</Button>}
      />
    );
  }

  // Skills come only from peers (>= 3 ratings in 90 days).
  const skills: SkillValues | null = effective?.source === "peers" ? effective.skills : null;
  const average = skills ? playerSkillAverage(skills) : null;
  const telegram = telegramHref(player);

  return (
    <PageContainer narrow>
      <div className="flex items-center justify-between">
        <IconButton label="Назад" onClick={() => navigate("/players")}>
          <ChevronLeft className="size-5" />
        </IconButton>
        <IconButton label="Редактировать" onClick={() => setEditOpen(true)}>
          <Pencil className="size-[18px]" />
        </IconButton>
      </div>

      <div className={reveal ? "anim-enter" : undefined}>
        <div className="mt-4 flex items-center gap-4">
          <Avatar name={player.full_name} size="lg" />
          <div className="min-w-0">
            <h1 className="text-[26px] font-bold leading-tight tracking-tight">
              {player.full_name}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-muted">
              {!player.is_active && (
                <span className="rounded-full bg-surface-secondary px-2.5 py-0.5 text-xs font-semibold">
                  Неактивный
                </span>
              )}
              {average != null && (
                <span className="inline-flex items-center gap-1 text-foreground">
                  <Rating label="Средний рейтинг" value={average} />
                  <span className="text-muted">/ {PLAYER_SKILL_MAX}</span>
                </span>
              )}
              <span>
                {effective?.source === "peers"
                  ? `оценки ребят · ${effective.peer_count}`
                  : "мало оценок"}
              </span>
              {telegram && (
                <a
                  href={telegram}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
                >
                  {player.telegram_username ? `@${player.telegram_username.replace(/^@/, "")}` : "Telegram"}
                  <ExternalLink className="size-3.5" />
                </a>
              )}
              {player.phone && <span>{player.phone}</span>}
            </div>
          </div>
        </div>

        {player.pending_review && (
          <Card className="mt-4">
            <p className="text-[15px] font-semibold">Добавлен ботом из Telegram</p>
            <p className="mt-1 text-sm text-muted">
              Нажал «Иду», а в списке его не было. Если это кто-то из своих, но без ника в карточке, —
              объедините, чтобы не было двух карточек.
            </p>
            <ButtonStack className="mt-3">
              <Button onClick={() => void confirmNewcomer()} disabled={reviewBusy}>
                Новый игрок, всё верно
              </Button>
              <Button variant="secondary" className="bg-background hover:bg-border" onClick={() => setMergeOpen(true)} disabled={reviewBusy}>
                Это дубль…
              </Button>
            </ButtonStack>
          </Card>
        )}

        {player.positions && player.positions.length > 0 && (
          <PositionChips positions={player.positions} className="mt-4" />
        )}
        {player.notes && (
          <Card className="mt-4 whitespace-pre-wrap text-[15px]">{player.notes}</Card>
        )}

        {error && (
          <Banner tone="danger" className="mt-4">
            {error}
          </Banner>
        )}

        <PlayerDebts playerId={player.id} />

        {statsQuery.isPending ? (
          <PlayerStatsSkeleton />
        ) : stats ? (
          <div data-testid="player-stats">
            <PlayerTiles player={stats} />
            <PlayerGrowth player={stats} />
            <PlayerSkills player={stats} />
          </div>
        ) : (
          <>
            <SectionTitle>Навыки</SectionTitle>
            {skills ? (
              <div className="flex flex-col gap-4">
                <Card>
                  <SkillGroup
                    title="Общие"
                    radarFields={PLAYER_SKILL_RADAR_ORDER}
                    barFields={PLAYER_SKILL_FIELDS}
                    player={skills}
                  />
                </Card>
                <Card>
                  <SkillGroup
                    title="Волейбольные"
                    radarFields={PLAYER_VOLLEY_SKILL_FIELDS}
                    barFields={PLAYER_VOLLEY_SKILL_FIELDS}
                    player={skills}
                  />
                </Card>
              </div>
            ) : (
              <Card className="px-6 py-8 text-center">
                <p className="text-[15px] font-semibold">Пока мало оценок</p>
                <p className="mt-1 text-sm text-muted">
                  Нужно 3 оценки за 90 дней.
                </p>
              </Card>
            )}
          </>
        )}

        <Button variant="secondary" size="lg" className="mt-8 w-full" onClick={() => setActiveAsk(true)}>
          {player.is_active ? "Сделать неактивным" : "Вернуть в активные"}
        </Button>
      </div>

      <PlayerFormModal
        isOpen={editOpen}
        initialValue={player}
        onClose={() => setEditOpen(false)}
        onSubmit={handleSubmit}
      />
      <MergePlayerModal
        isOpen={mergeOpen}
        duplicate={player}
        onClose={() => setMergeOpen(false)}
        onMerged={(into) => {
          setMergeOpen(false);
          void afterMerge(client, player.id);
          navigate(`/players/${into.id}`, { replace: true });
        }}
      />
      <ConfirmDialog
        isOpen={activeAsk}
        title={player.is_active ? "Сделать игрока неактивным?" : "Вернуть игрока в активные?"}
        description={
          player.is_active
            ? "Игрок не будет показываться при добавлении в игры. История участия сохранится."
            : undefined
        }
        confirmLabel={player.is_active ? "Сделать неактивным" : "Вернуть"}
        destructive={player.is_active}
        onConfirm={toggleActive}
        onClose={() => setActiveAsk(false)}
      />
    </PageContainer>
  );
}

function SkillGroup({
  title,
  radarFields,
  barFields,
  player,
}: {
  title: string;
  radarFields: readonly PlayerSkillField[];
  barFields: readonly PlayerSkillField[];
  player: SkillValues;
}) {
  return (
    <div>
      <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">
        {title}
      </div>
      <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
        <div className="flex justify-center">
          <SkillRadar player={player} fields={radarFields} />
        </div>
        <div className="flex flex-col gap-2.5">
          {barFields.map((field) => (
            <SkillBar
              key={field}
              label={PLAYER_SKILL_LABEL_ALL[field]}
              value={player[field]}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function SkillBar({ label, value }: { label: string; value: number | null }) {
  const pct = value != null ? (value / PLAYER_SKILL_MAX) * 100 : 0;
  return (
    <div className="flex items-center gap-3">
      <span className="w-28 shrink-0 text-sm text-muted">{label}</span>
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-background">
        <div
          className={cn(
            "h-full rounded-full bg-accent transition-[width]",
            value == null && "bg-transparent",
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="w-8 shrink-0 text-right text-sm font-medium tabular-nums">
        {value != null ? formatDecimal(value) : "—"}
      </span>
    </div>
  );
}
