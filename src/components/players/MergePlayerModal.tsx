import { useEffect, useMemo, useState } from "react";
import { AppModal, Avatar, Banner, Button, ListRow, SearchField } from "@/components/ui";
import { playersService } from "@/services/playersService";
import type { Player } from "@/types/domain";

interface MergePlayerModalProps {
  isOpen: boolean;
  /** The duplicate (usually added by the bot). It is deleted after the merge. */
  duplicate: Player;
  onClose: () => void;
  onMerged: (into: Player) => void;
}

/** «Это дубль»: pick the existing card; games, ratings and Telegram move to it. */
export function MergePlayerModal({ isOpen, duplicate, onClose, onMerged }: MergePlayerModalProps) {
  const [players, setPlayers] = useState<Player[]>([]);
  const [search, setSearch] = useState("");
  const [target, setTarget] = useState<Player | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTarget(null);
    setSearch("");
    setError(null);
    playersService
      .list()
      .then((list) => setPlayers(list.filter((p) => p.id !== duplicate.id)))
      .catch((e) => setError(e instanceof Error ? e.message : "Не удалось загрузить игроков"));
  }, [isOpen, duplicate.id]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return players.filter(
      (p) =>
        !term ||
        p.full_name.toLowerCase().includes(term) ||
        (p.telegram_username ?? "").toLowerCase().includes(term),
    );
  }, [players, search]);

  async function merge() {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      await playersService.merge(duplicate.id, target.id);
      onMerged(target);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось объединить");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppModal
      isOpen={isOpen}
      onOpenChange={(open) => !open && onClose()}
      title={target ? "Объединить?" : "Кто это на самом деле?"}
      footer={
        target ? (
          <>
            <Button variant="secondary" onClick={() => setTarget(null)} disabled={busy}>
              Назад
            </Button>
            <Button onClick={() => void merge()} disabled={busy}>
              Объединить
            </Button>
          </>
        ) : undefined
      }
    >
      {error && (
        <Banner tone="danger" className="mb-3">
          {error}
        </Banner>
      )}
      {target ? (
        <p className="text-[15px]">
          Карточка «{duplicate.full_name}» удалится. Её игры, оценки и Telegram
          {duplicate.telegram_username ? ` (@${duplicate.telegram_username.replace(/^@/, "")})` : ""} перейдут
          к игроку <b>{target.full_name}</b>.
        </p>
      ) : (
        <>
          <SearchField className="mb-2" value={search} onChange={setSearch} placeholder="Имя или Telegram" />
          <div className="max-h-[50dvh] overflow-y-auto">
            {filtered.map((p) => (
              <ListRow
                key={p.id}
                onClick={() => setTarget(p)}
                muted={!p.is_active}
                leading={<Avatar name={p.full_name} />}
                title={p.full_name}
                subtitle={p.telegram_username ? `@${p.telegram_username.replace(/^@/, "")}` : "без ника"}
              />
            ))}
            {filtered.length === 0 && <p className="py-4 text-sm text-muted">Никого не нашли</p>}
          </div>
        </>
      )}
    </AppModal>
  );
}
