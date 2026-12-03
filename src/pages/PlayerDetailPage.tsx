import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ChevronLeft, ExternalLink, Pencil } from "lucide-react";
import {
  Avatar,
  Banner,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  IconButton,
  LoadingState,
  Rating,
  SectionTitle,
} from "@/components/ui";
import { PageContainer } from "@/components/layout/PageContainer";
import { PositionChips } from "@/components/players/PositionChips";
import { SkillRadar } from "@/components/players/SkillRadar";
import { PlayerFormModal } from "@/components/players/PlayerFormModal";
import { playersService } from "@/services/playersService";
import { telegramHref } from "@/lib/players";
import { cn } from "@/lib/utils";
import {
  PLAYER_SKILL_FIELDS,
  PLAYER_SKILL_LABEL_ALL,
  PLAYER_SKILL_MAX,
  PLAYER_SKILL_RADAR_ORDER,
  PLAYER_VOLLEY_SKILL_FIELDS,
  playerHasSkills,
  playerSkillAverage,
  type PlayerSkillField,
  type EffectiveSkillsRow,
  type Player,
  type PlayerInsert,
  type SkillValues,
} from "@/types/domain";

export default function PlayerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [player, setPlayer] = useState<Player | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [activeAsk, setActiveAsk] = useState(false);
  const [effective, setEffective] = useState<EffectiveSkillsRow | null>(null);

  const refresh = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [data, eff] = await Promise.all([
        playersService.getById(id),
        playersService.listEffectiveSkills().catch(() => [] as EffectiveSkillsRow[]),
      ]);
      if (!data) setError("Игрок не найден");
      setPlayer(data);
      setEffective(eff.find((r) => r.player_id === id) ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function handleSubmit(payload: PlayerInsert) {
    if (!player) return;
    await playersService.update(player.id, payload);
    await refresh();
  }

  async function toggleActive() {
    if (!player) return;
    await playersService.setActive(player.id, !player.is_active);
    await refresh();
  }

  if (loading) return <LoadingState />;
  if (!player) {
    return (
      <EmptyState
        title="Игрок не найден"
        description={error ?? undefined}
        action={<Button onClick={() => navigate("/players")}>К списку игроков</Button>}
      />
    );
  }

  // Effective skills: peer average when there are enough ratings, else manual.
  const skills: SkillValues = effective?.skills ?? player;
  const average = playerSkillAverage(skills);
  const hasSkills = playerHasSkills(skills);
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
                : "стартовые навыки"}
            </span>
            {telegram && (
              <a
                href={telegram}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 underline-offset-4 hover:underline"
              >
                {player.telegram_username || "Telegram"}
                <ExternalLink className="size-3.5" />
              </a>
            )}
            {player.phone && <span>{player.phone}</span>}
          </div>
        </div>
      </div>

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

      <SectionTitle>Навыки</SectionTitle>
      {hasSkills ? (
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
          <p className="text-[15px] font-semibold">Навыки не заданы</p>
          <p className="mt-1 text-sm text-muted">
            Оцените игрока (0–5), чтобы балансировать команды.
          </p>
          <Button className="mt-4" onClick={() => setEditOpen(true)}>
            Оценить навыки
          </Button>
        </Card>
      )}

      <Button variant="secondary" size="lg" className="mt-8 w-full" onClick={() => setActiveAsk(true)}>
        {player.is_active ? "Сделать неактивным" : "Вернуть в активные"}
      </Button>

      <PlayerFormModal
        isOpen={editOpen}
        initialValue={player}
        onClose={() => setEditOpen(false)}
        onSubmit={handleSubmit}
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
  player: SkillValues | Player;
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
      <span className="w-5 shrink-0 text-right text-sm font-medium tabular-nums">
        {value ?? "—"}
      </span>
    </div>
  );
}
