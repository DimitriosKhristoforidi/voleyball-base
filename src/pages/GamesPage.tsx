import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { invalidateGames, useGamesList, useVenues } from "@/queries/listQueries";
import { GamesSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { ChevronDown, Plus, Volleyball } from "lucide-react";
import {
  Banner,
  Button,
  EmptyState,
  IconButton,
  ScreenHeader,
  SectionTitle,
  useRevealAfterLoad,
} from "@/components/ui";
import { PageContainer } from "@/components/layout/PageContainer";
import { GameFormModal } from "@/components/games/GameFormModal";
import { GameListRow } from "@/components/games/GameListRow";
import { gamesService } from "@/services/gamesService";
import type { GameDetail, GameInsert, Venue } from "@/types/domain";

export default function GamesPage() {
  const client = useQueryClient();
  const upcomingQuery = useGamesList("upcoming");
  const upcoming = useMemo<GameDetail[]>(
    () => [...(upcomingQuery.data ?? [])].reverse(),
    [upcomingQuery.data],
  );
  const venues: Venue[] = useVenues().data ?? [];
  const [showPast, setShowPast] = useState(false);
  const pastQuery = useGamesList("past", showPast);
  const past: GameDetail[] | null = showPast ? (pastQuery.data ?? null) : null;
  const pastLoading = showPast && pastQuery.isPending;
  const loading = upcomingQuery.isPending;
  const reveal = useRevealAfterLoad(loading);
  const error =
    upcomingQuery.error instanceof Error
      ? upcomingQuery.error.message
      : pastQuery.error instanceof Error
        ? pastQuery.error.message
        : null;
  const [formOpen, setFormOpen] = useState(false);

  function loadPast() {
    setShowPast(true);
  }

  async function handleCreate(payload: GameInsert) {
    await gamesService.create(payload);
    await invalidateGames(client);
  }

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

      {loading ? (
        <GamesSkeleton />
      ) : upcoming.length === 0 ? (
        <EmptyState
          title="Предстоящих игр нет"
          description="Создайте новую игру кнопкой «+»"
          icon={Volleyball}
        />
      ) : (
        <div className={reveal ? "anim-stagger" : undefined}>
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
