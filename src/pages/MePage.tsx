/** /me — the «Я» tab: the card of the player this device remembers, or «Кто ты?». */
import { useEffect, useMemo, useState } from "react";
import { Users } from "lucide-react";
import { Avatar, Banner, Button, ButtonStack, EmptyState, ListRow, ScreenHeader, SearchField } from "@/components/ui";
import { PublicShell } from "@/components/layout/PublicShell";
import { PublicPlayerView } from "@/components/players/PublicPlayerView";
import { PublicPlayerSkeleton, WhoListSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { forgetMe, loadMe, saveMe } from "@/lib/ratingDraft";
import { usePublicPlayer, usePublicStats } from "@/queries/publicQueries";

export default function MePage() {
  const [meId, setMeId] = useState<string | null>(() => loadMe());

  const pick = (id: string) => {
    saveMe(id);
    setMeId(id);
  };
  const forget = () => {
    forgetMe();
    setMeId(null);
  };

  return meId ? <MyCard id={meId} onGone={forget} /> : <WhoAreYou onPick={pick} />;
}

function MyCard({ id, onGone }: { id: string; onGone: () => void }) {
  const query = usePublicPlayer(id);
  const player = query.data;

  // Merged or deleted since the device remembered them: ask again.
  useEffect(() => {
    if (player === null) onGone();
  }, [player, onGone]);

  if (player === undefined && query.error) {
    return (
      <PublicShell>
        <Banner tone="danger">{query.error instanceof Error ? query.error.message : "Не удалось загрузить"}</Banner>
        <ButtonStack className="mt-4">
          <Button onClick={() => void query.refetch()}>Повторить</Button>
          <Button variant="secondary" onClick={onGone}>
            Это не я
          </Button>
        </ButtonStack>
      </PublicShell>
    );
  }
  const notMe = (
    <div className="mb-1 flex justify-end">
      <Button variant="ghost" size="sm" onClick={onGone}>
        Это не я
      </Button>
    </div>
  );
  if (!player) {
    return (
      <PublicShell>
        {notMe}
        <PublicPlayerSkeleton id={id} back={false} />
      </PublicShell>
    );
  }
  return (
    <PublicShell>
      {notMe}
      <PublicPlayerView player={player} back={false} />
    </PublicShell>
  );
}

function WhoAreYou({ onPick }: { onPick: (id: string) => void }) {
  const [search, setSearch] = useState("");
  const query = usePublicStats();
  const stats = query.data;
  const error = !stats && query.error ? (query.error instanceof Error ? query.error.message : "Не удалось загрузить") : null;

  const players = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("ru");
    return [...(stats?.players ?? [])]
      .filter((p) => !q || p.full_name.toLocaleLowerCase("ru").includes(q))
      .sort((a, b) => a.full_name.localeCompare(b.full_name, "ru"));
  }, [stats, search]);

  return (
    <PublicShell>
      <ScreenHeader title="Кто ты?" subtitle="Выбери себя — устройство запомнит" />
      {error && <Banner tone="danger" className="mb-3">{error}</Banner>}
      {!stats && !error ? (
        <WhoListSkeleton />
      ) : stats ? (
        <>
          <SearchField value={search} onChange={setSearch} placeholder="Найти себя" className="mb-3" />
          {players.length === 0 ? (
            <EmptyState title="Никого не нашли" icon={Users} />
          ) : (
            <div className="flex flex-col">
              {players.map((p) => (
                <ListRow
                  key={p.id}
                  leading={<Avatar name={p.full_name} />}
                  title={p.full_name}
                  onClick={() => onPick(p.id)}
                />
              ))}
            </div>
          )}
        </>
      ) : null}
    </PublicShell>
  );
}
