/** /g — the «Игры» tab of the players' app: upcoming and past games. No login. */
import { CalendarDays } from "lucide-react";
import { Banner, EmptyState, ScreenHeader, useRevealAfterLoad } from "@/components/ui";
import { cn } from "@/lib/utils";
import { PublicShell } from "@/components/layout/PublicShell";
import { PublicGameCard } from "@/components/games/PublicGameCard";
import { PublicGamesSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { usePublicGames } from "@/queries/publicQueries";
import type { PublicGameCard as Card } from "@/types/domain";

export default function PublicGamesPage() {
  const query = usePublicGames();
  const list = query.data;
  // A failed background refresh keeps what is already on screen.
  const reveal = useRevealAfterLoad(!list && !query.error);
  const error = !list && query.error ? (query.error instanceof Error ? query.error.message : "Не удалось загрузить") : null;

  return (
    <PublicShell>
      <ScreenHeader title="Игры" />
      {error && <Banner tone="danger" className="mb-3">{error}</Banner>}
      {!list && !error ? (
        <PublicGamesSkeleton />
      ) : list ? (
        <div className="flex flex-col gap-6">
          <Section title="Ближайшие" games={list.upcoming} stagger={reveal}>
            <EmptyState title="Ближайших игр пока нет" icon={CalendarDays} />
          </Section>
          {list.past.length > 0 && <Section title="Прошедшие" games={list.past} past stagger={reveal} />}
        </div>
      ) : null}
    </PublicShell>
  );
}

function Section({
  title,
  games,
  past,
  stagger,
  children,
}: {
  title: string;
  games: Card[];
  past?: boolean;
  /** Cards come in with a short ladder (right after loading). */
  stagger?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <section>
      <h2 className="mb-2 text-base font-semibold">{title}</h2>
      {games.length === 0 ? (
        children
      ) : (
        <div className={cn("grid grid-cols-1 gap-2 md:grid-cols-2", stagger && "anim-stagger")}>
          {games.map((g) => (
            <PublicGameCard key={g.id} game={g} past={past} />
          ))}
        </div>
      )}
    </section>
  );
}
