import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, Search, Star } from "lucide-react";
import { LoadingState } from "@/components/common/LoadingState";
import { EmptyState } from "@/components/common/EmptyState";
import { Avatar, ListRow, SectionTitle } from "@/components/common/ListRow";
import { RoundButton, ScreenHeader } from "@/components/common/ScreenHeader";
import { PageContainer } from "@/components/layout/PageContainer";
import { PlayerFormModal } from "@/components/players/PlayerFormModal";
import { playersService } from "@/services/playersService";
import { initials } from "@/lib/roster";
import { positionsText } from "@/lib/players";
import {
  playerSkillAverage,
  type Player,
  type PlayerInsert,
} from "@/types/domain";

export default function PlayersPage() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      setPlayers(await playersService.list());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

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

  const active = filtered.filter((p) => p.is_active);
  const inactive = filtered.filter((p) => !p.is_active);

  async function handleCreate(payload: PlayerInsert) {
    await playersService.create(payload);
    await refresh();
  }

  if (loading) return <LoadingState />;

  return (
    <PageContainer narrow>
      <ScreenHeader
        title="Игроки"
        subtitle={`${players.filter((p) => p.is_active).length} активных`}
        actions={
          <RoundButton label="Добавить игрока" primary onClick={() => setFormOpen(true)}>
            <Plus className="size-5" />
          </RoundButton>
        }
      />

      <label className="relative mb-2 block">
        <span className="sr-only">Поиск</span>
        <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Имя, Telegram или телефон"
          className="h-12 w-full rounded-full bg-surface-secondary pl-11 pr-4 text-base outline-none placeholder:text-muted focus-visible:ring-2 focus-visible:ring-ring/30"
        />
      </label>

      {error && (
        <div className="mb-3 rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger-soft-foreground">
          {error}
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title={search ? "Игроки не найдены" : "Игроков ещё нет"}
          description={search ? "Попробуйте другой запрос" : "Добавьте первого игрока кнопкой «+»"}
          icon="👥"
        />
      ) : (
        <>
          <div>{active.map((p) => <PlayerRow key={p.id} player={p} />)}</div>
          {inactive.length > 0 && (
            <>
              <SectionTitle>Неактивные · {inactive.length}</SectionTitle>
              <div>{inactive.map((p) => <PlayerRow key={p.id} player={p} />)}</div>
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

function PlayerRow({ player }: { player: Player }) {
  const avg = playerSkillAverage(player);
  return (
    <ListRow
      to={`/players/${player.id}`}
      muted={!player.is_active}
      leading={<Avatar text={initials(player.full_name)} />}
      title={player.full_name}
      subtitle={positionsText(player.positions) || "позиция не указана"}
      trailing={
        avg != null ? (
          <span className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums">
            <Star className="size-3.5 fill-money text-money" />
            {avg.toFixed(1)}
          </span>
        ) : undefined
      }
    />
  );
}
