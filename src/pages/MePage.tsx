/** /me — the «Я» tab: the card of the player this device remembers, or «Кто ты?». */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Users } from "lucide-react";
import { Avatar, Banner, Button, ButtonStack, EmptyState, ListRow, ScreenHeader, SearchField } from "@/components/ui";
import { PublicShell } from "@/components/layout/PublicShell";
import { PublicPlayerView } from "@/components/players/PublicPlayerView";
import { PublicPlayerSkeleton, WhoListSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { ConfirmIdentity } from "@/components/identity/ConfirmIdentity";
import { forgetMe, loadMe, saveMe } from "@/lib/ratingDraft";
import { identityService } from "@/services/identityService";
import type { DeviceMe } from "@/types/domain";
import { usePublicPlayer, usePublicStats } from "@/queries/publicQueries";

type Chosen = { id: string; name: string };

export default function MePage() {
  const [stored] = useState(loadMe);
  // The device's player, checked against the server before the card is shown.
  const [me, setMe] = useState<DeviceMe | null>(null);
  const [checking, setChecking] = useState(stored !== null);
  // Who «Кто ты?» is confirming now / whose card is shown without remembering (no Telegram).
  const [confirming, setConfirming] = useState<Chosen | null>(null);
  const [guest, setGuest] = useState<Chosen | null>(null);

  useEffect(() => {
    if (!stored) return;
    let alive = true;
    identityService
      .check(stored.secret)
      .then((playerId) => {
        if (!alive) return;
        if (playerId === stored.playerId) setMe(stored);
        else forgetMe(); // expired, withdrawn, merged or deleted
      })
      .catch(() => {
        // Network error: not confirmed for now, but the device keeps its secret.
      })
      .finally(() => alive && setChecking(false));
    return () => {
      alive = false;
    };
  }, [stored]);

  /** «Это не я» on a confirmed player: forget here and on the server (in the background). */
  const forget = () => {
    const current = loadMe();
    if (current) identityService.forget(current.secret).catch(() => {});
    forgetMe();
    setMe(null);
  };

  if (me) return <MyCard id={me.playerId} onGone={forget} />;
  if (checking && stored) {
    return (
      <PublicShell>
        <PublicPlayerSkeleton id={stored.playerId} back={false} />
      </PublicShell>
    );
  }
  if (guest) {
    return (
      <MyCard
        id={guest.id}
        onGone={() => setGuest(null)}
        banner={<Banner tone="info" className="mb-3">Чтобы запомнить тебя на этом устройстве, нужен Telegram</Banner>}
      />
    );
  }
  if (confirming) {
    return (
      <PublicShell>
        <ScreenHeader title="Кто ты?" subtitle="Выбери себя и подтверди в Telegram" />
        <ConfirmIdentity
          key={confirming.id}
          playerName={confirming.name}
          playerId={confirming.id}
          onConfirmed={(next) => {
            // Confirmed as someone else: the old secret is withdrawn on the server (in the background).
            const old = loadMe();
            if (old && old.secret !== next.secret) identityService.forget(old.secret).catch(() => {});
            saveMe(next);
            setMe(next);
            setConfirming(null);
          }}
          onNotMe={() => setConfirming(null)}
          onNoTelegram={() => {
            setGuest(confirming);
            setConfirming(null);
          }}
        />
      </PublicShell>
    );
  }
  return <WhoAreYou onPick={(id, name) => setConfirming({ id, name })} />;
}

function MyCard({ id, onGone, banner }: { id: string; onGone: () => void; banner?: ReactNode }) {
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
    <Button variant="ghost" size="sm" onClick={onGone}>
      Это не я
    </Button>
  );
  if (!player) {
    return (
      <PublicShell>
        {banner}
        <PublicPlayerSkeleton id={id} back={false} actions={notMe} />
      </PublicShell>
    );
  }
  return (
    <PublicShell>
      {banner}
      <PublicPlayerView player={player} back={false} actions={notMe} />
    </PublicShell>
  );
}

function WhoAreYou({ onPick }: { onPick: (id: string, name: string) => void }) {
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
      <ScreenHeader title="Кто ты?" subtitle="Выбери себя и подтверди в Telegram" />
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
                  onClick={() => onPick(p.id, p.full_name)}
                />
              ))}
            </div>
          )}
        </>
      ) : null}
    </PublicShell>
  );
}
