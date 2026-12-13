import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { invalidatePlayers, useEffectiveRows, usePlayers } from "@/queries/listQueries";
import { PlayersSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { BarChart3, Plus, Users } from "lucide-react";
import { Link } from "react-router-dom";
import {
  Avatar,
  Banner,
  Button,
  EmptyState,
  IconButton,
  ListRow,
  Rating,
  ScreenHeader,
  Skeleton,
  useRevealAfterLoad,
  SearchField,
  SectionTitle,
} from "@/components/ui";
import { PageContainer } from "@/components/layout/PageContainer";
import { PlayerFormModal } from "@/components/players/PlayerFormModal";
import { playersService } from "@/services/playersService";
import { positionsText } from "@/lib/players";
import { overallRating } from "@/lib/skills";
import {
  type Player,
  type PlayerInsert,
} from "@/types/domain";

export default function PlayersPage() {
  const client = useQueryClient();
  const playersQuery = usePlayers();
  const effectiveRows = useEffectiveRows().data;
  const players = useMemo<Player[]>(() => playersQuery.data ?? [], [playersQuery.data]);
  const ratings = useMemo(
    () =>
      new Map<string, number | null>(
        (effectiveRows ?? [])
          .filter((e) => e.source === "peers")
          .map((e) => [e.player_id, overallRating(e.skills)]),
      ),
    [effectiveRows],
  );
  const loading = playersQuery.isPending;
  const reveal = useRevealAfterLoad(loading);
  const error = playersQuery.error instanceof Error ? playersQuery.error.message : null;
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return players;
    return players.filter(
      (p) =>
        p.full_name.toLowerCase().includes(term) ||
        (p.telegram_username ?? "").toLowerCase().includes(term) ||
        (p.telegram_url ?? "").toLowerCase().includes(term) ||
        (p.phone ?? "").toLowerCase().includes(term),
    );
  }, [players, search]);

  const newcomers = filtered.filter((p) => p.pending_review);
  const active = filtered.filter((p) => p.is_active && !p.pending_review);
  const inactive = filtered.filter((p) => !p.is_active && !p.pending_review);

  async function handleCreate(payload: PlayerInsert) {
    await playersService.create(payload);
    await invalidatePlayers(client);
  }

  return (
    <PageContainer narrow>
      <ScreenHeader
        title="Игроки"
        subtitle={
          loading ? <Skeleton inline className="h-4 w-24" /> : `${players.filter((p) => p.is_active).length} активных`
        }
        actions={
          <>
            {/* Public stats (/stats): the same page the group sees, no login. */}
            <Button asChild variant="secondary">
              <Link to="/stats" aria-label="Статистика игроков" title="Статистика игроков">
                <BarChart3 />
                Статистика
              </Link>
            </Button>
            <IconButton label="Добавить игрока" variant="primary" onClick={() => setFormOpen(true)}>
              <Plus className="size-5" />
            </IconButton>
          </>
        }
      />

      <SearchField className="mb-2" value={search} onChange={setSearch} placeholder="Имя, Telegram или телефон" />

      {error && (
        <Banner tone="danger" className="mb-3">
          {error}
        </Banner>
      )}

      {loading ? (
        <PlayersSkeleton />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={search ? "Игроки не найдены" : "Игроков ещё нет"}
          description={search ? "Попробуйте другой запрос" : "Добавьте первого игрока кнопкой «+»"}
          icon={Users}
        />
      ) : (
        <>
          {newcomers.length > 0 && (
            <>
              <SectionTitle>Новые из Telegram · {newcomers.length}</SectionTitle>
              <div>
                {newcomers.map((p) => (
                  <ListRow
                    key={p.id}
                    to={`/players/${p.id}`}
                    leading={<Avatar name={p.full_name} />}
                    title={p.full_name}
                    subtitle={`${p.telegram_username ? `@${p.telegram_username.replace(/^@/, "")} · ` : ""}проверьте: новый или дубль`}
                  />
                ))}
              </div>
              <SectionTitle>Все</SectionTitle>
            </>
          )}
          <div className={reveal ? "anim-stagger" : undefined}>
            {active.map((p) => <PlayerRow key={p.id} player={p} rating={ratings.get(p.id)} />)}
          </div>
          {inactive.length > 0 && (
            <>
              <SectionTitle>Неактивные · {inactive.length}</SectionTitle>
              <div>{inactive.map((p) => <PlayerRow key={p.id} player={p} rating={ratings.get(p.id)} />)}</div>
            </>
          )}
        </>
      )}

      <PlayerFormModal
        isOpen={formOpen}
        initialValue={null}
        onClose={() => setFormOpen(false)}
        onSubmit={handleCreate}
      />
    </PageContainer>
  );
}

function PlayerRow({ player, rating }: { player: Player; rating: number | null | undefined }) {
  return (
    <ListRow
      to={`/players/${player.id}`}
      muted={!player.is_active}
      leading={<Avatar name={player.full_name} />}
      title={player.full_name}
      subtitle={positionsText(player.positions) || "позиция не указана"}
      trailing={
        rating != null ? <Rating label="Рейтинг" value={rating} /> : undefined
      }
    />
  );
}
