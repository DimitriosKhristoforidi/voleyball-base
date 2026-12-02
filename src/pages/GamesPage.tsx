import { useCallback, useEffect, useState } from "react";
import { ChevronDown, Plus } from "lucide-react";
import { LoadingState } from "@/components/common/LoadingState";
import { EmptyState } from "@/components/common/EmptyState";
import { SectionTitle } from "@/components/common/ListRow";
import { RoundButton, ScreenHeader } from "@/components/common/ScreenHeader";
import { PageContainer } from "@/components/layout/PageContainer";
import { GameFormModal } from "@/components/games/GameFormModal";
import { GameListRow } from "@/components/games/GameListRow";
import { gamesService } from "@/services/gamesService";
import { venuesService } from "@/services/venuesService";
import type { GameDetail, GameInsert, Venue } from "@/types/domain";

export default function GamesPage() {
  const [upcoming, setUpcoming] = useState<GameDetail[]>([]);
  const [past, setPast] = useState<GameDetail[] | null>(null);
  const [venues, setVenues] = useState<Venue[]>([]);
  const [loading, setLoading] = useState(true);
  const [pastLoading, setPastLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const [g, v] = await Promise.all([
        gamesService.listWithParticipants({ range: "upcoming" }),
        venuesService.list(),
      ]);
      setUpcoming([...g].reverse());
      setVenues(v);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function loadPast() {
    setPastLoading(true);
    try {
      setPast(await gamesService.listWithParticipants({ range: "past", limit: 50 }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки");
    } finally {
      setPastLoading(false);
    }
  }

  async function handleCreate(payload: GameInsert) {
    await gamesService.create(payload);
    await refresh();
  }

  if (loading) return <LoadingState />;

  return (
    <PageContainer narrow>
      <ScreenHeader
        title="Игры"
        actions={
          <RoundButton label="Новая игра" primary onClick={() => setFormOpen(true)}>
            <Plus className="size-5" />
          </RoundButton>
        }
      />

      {error && (
        <div className="mb-3 rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger-soft-foreground">
          {error}
        </div>
      )}

      {upcoming.length === 0 ? (
        <EmptyState
          title="Предстоящих игр нет"
          description="Создайте новую игру кнопкой «+»"
          icon="🏐"
        />
      ) : (
        <div>
          {upcoming.map((g) => (
            <GameListRow key={g.id} game={g} />
          ))}
        </div>
      )}

      {past == null ? (
        <button
          type="button"
          onClick={() => void loadPast()}
          disabled={pastLoading}
          className="mt-6 flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-surface-secondary text-sm font-semibold disabled:opacity-60"
        >
          {pastLoading ? "Загружаем…" : "Показать прошедшие"}
          <ChevronDown className="size-4" />
        </button>
      ) : (
        <>
          <SectionTitle>Прошедшие · {past.length}</SectionTitle>
          {past.length === 0 ? (
            <p className="py-4 text-sm text-muted">Прошедших игр нет</p>
          ) : (
            <div>
              {past.map((g) => (
                <GameListRow key={g.id} game={g} />
              ))}
            </div>
          )}
        </>
      )}

      <GameFormModal
        isOpen={formOpen}
        initialValue={null}
        venues={venues}
        onClose={() => setFormOpen(false)}
        onSubmit={handleCreate}
      />
    </PageContainer>
  );
}
