import { useCallback, useEffect, useState } from "react";
import { GamesSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { ChevronDown, Plus, Volleyball } from "lucide-react";
import {
  Banner,
  Button,
  EmptyState,
  IconButton,
  ScreenHeader,
  SectionTitle,
} from "@/components/ui";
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
      setPast(await gamesService.listWithParticipants({ range: "past" }));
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

  if (loading) return <GamesSkeleton />;

  return (
    <PageContainer narrow>
      <ScreenHeader
        title="Игры"
        actions={
          <IconButton label="Новая игра" variant="primary" onClick={() => setFormOpen(true)}>
            <Plus className="size-5" />
          </IconButton>
        }
      />

      {error && (
        <Banner tone="danger" className="mb-3">
          {error}
        </Banner>
      )}

      {upcoming.length === 0 ? (
        <EmptyState
          title="Предстоящих игр нет"
          description="Создайте новую игру кнопкой «+»"
          icon={Volleyball}
        />
      ) : (
        <div>
          {upcoming.map((g) => (
            <GameListRow key={g.id} game={g} />
          ))}
        </div>
      )}

      {past == null ? (
        <Button variant="secondary" className="mt-6 w-full" loading={pastLoading} onClick={() => void loadPast()}>
          {pastLoading ? "Загружаем…" : "Показать прошедшие"}
          {!pastLoading && <ChevronDown />}
        </Button>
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
