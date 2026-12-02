import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { MapPin, Volleyball } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";

import { gamesService } from "@/services/gamesService";
import { formatDateHeadingRu, formatTimeRange } from "@/lib/date";
import type { PublicGameView } from "@/types/domain";

export default function PublicGamePage() {
  const { id } = useParams<{ id: string }>();
  const [game, setGame] = useState<PublicGameView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      setError("Ссылка недействительна");
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    gamesService
      .getPublicView(id)
      .then((data) => {
        if (cancelled) return;
        if (!data) {
          setError("Игра не найдена");
          setGame(null);
        } else {
          setGame(data);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Ошибка загрузки");
        setGame(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return (
      <PageShell>
        <div className="flex flex-col items-center gap-3 py-16">
          <Spinner size="lg" color="accent" />
          <span className="text-sm text-muted">Загрузка…</span>
        </div>
      </PageShell>
    );
  }

  if (error || !game) {
    return (
      <PageShell>
        <p className="py-16 text-center text-lg font-semibold">{error ?? "Игра не найдена"}</p>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <div className="flex items-center gap-2 text-[15px] font-semibold text-muted">
        <span className="flex size-8 items-center justify-center rounded-full bg-accent text-accent-foreground">
          <Volleyball className="size-4" />
        </span>
        {game.title?.trim() || "Волейбол"}
      </div>

      <h1 className="mt-5 text-[32px] font-bold leading-tight tracking-tight">
        {formatDateHeadingRu(game.game_date)}
      </h1>
      <p className="mt-1 text-lg text-muted">
        {formatTimeRange(game.start_time, game.end_time) || "—"}
      </p>

      {game.status === "cancelled" && (
        <div className="mt-4 rounded-2xl bg-danger-soft px-4 py-3 text-center text-[15px] font-semibold text-danger-soft-foreground">
          Игра отменена
        </div>
      )}

      {game.venue && (
        <div className="mt-5 rounded-[20px] bg-surface-secondary p-4">
          <div className="text-[17px] font-semibold">{game.venue.name}</div>
          {game.venue.address && (
            <div className="mt-0.5 text-[15px] text-muted">{game.venue.address}</div>
          )}
          {game.venue.map_url && (
            <a
              href={game.venue.map_url}
              target="_blank"
              rel="noreferrer noopener"
              className="mt-3 inline-flex h-11 items-center gap-2 rounded-full bg-accent px-4 text-sm font-semibold text-accent-foreground"
            >
              <MapPin className="size-4" />
              Открыть на карте
            </a>
          )}
        </div>
      )}

      <div className="mt-7 flex items-baseline justify-between">
        <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">Кто идёт</h2>
        <span className="text-sm text-muted">
          {game.players.length}
          {game.max_players != null && ` из ${game.max_players}`}
        </span>
      </div>
      {game.players.length === 0 ? (
        <p className="py-4 text-[15px] text-muted">Пока никого нет</p>
      ) : (
        <ol className="mt-1">
          {game.players.map((p, i) => (
            <li
              key={`${p.full_name}-${i}`}
              className="flex min-h-12 items-center gap-3 border-b border-border/70 py-1.5 last:border-b-0"
            >
              <span className="w-6 shrink-0 text-right text-sm tabular-nums text-muted">{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-base font-medium">{p.full_name}</span>
              {p.telegram_username && (
                <span className="shrink-0 text-sm text-muted">{formatTelegram(p.telegram_username)}</span>
              )}
            </li>
          ))}
        </ol>
      )}
    </PageShell>
  );
}

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-full bg-background px-4 py-8 sm:py-12">
      <div className="mx-auto w-full max-w-lg">{children}</div>
    </div>
  );
}

function formatTelegram(username: string): string {
  const h = username.trim();
  return h.startsWith("@") ? h : `@${h}`;
}
