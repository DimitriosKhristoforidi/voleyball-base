import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { invalidateGames, useVenues } from "@/queries/listQueries";
import { qk } from "@/queries/keys";
import { VenuesSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { MapPin, Plus } from "lucide-react";
import {
  Banner,
  Button,
  ConfirmDialog,
  EmptyState,
  IconButton,
  ListRow,
  ScreenHeader,
  useRevealAfterLoad,
} from "@/components/ui";
import { PageContainer } from "@/components/layout/PageContainer";
import { VenueFormModal } from "@/components/venues/VenueFormModal";
import { venuesService } from "@/services/venuesService";
import { formatMoney } from "@/lib/roster";
import type { Venue, VenueInsert } from "@/types/domain";

export default function VenuesPage() {
  const client = useQueryClient();
  const venuesQuery = useVenues();
  const venues: Venue[] = venuesQuery.data ?? [];
  const loading = venuesQuery.isPending;
  const reveal = useRevealAfterLoad(loading);
  const [actionError, setError] = useState<string | null>(null);
  const error =
    actionError ?? (venuesQuery.error instanceof Error ? venuesQuery.error.message : null);
  // Venue names show on games too.
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: qk.venues }),
      invalidateGames(client),
      // Price per hour drives what each player owes on a game screen.
      client.invalidateQueries({ queryKey: qk.all.gameDetails }),
    ]);
  const [editing, setEditing] = useState<Venue | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<Venue | null>(null);

  function openForm(venue: Venue | null) {
    setEditing(venue);
    setFormOpen(true);
  }

  async function handleSubmit(payload: VenueInsert) {
    if (editing) await venuesService.update(editing.id, payload);
    else await venuesService.create(payload);
    await refresh();
  }

  async function handleDelete(venue: Venue) {
    setError(null);
    try {
      await venuesService.remove(venue.id);
      await refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Не удалось удалить";
      setError(/foreign key/i.test(msg) ? "Нельзя удалить: площадка используется в играх." : msg);
    }
  }

  return (
    <PageContainer narrow>
      <ScreenHeader
        title="Площадки"
        actions={
          <IconButton label="Новая площадка" variant="primary" onClick={() => openForm(null)}>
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
        <VenuesSkeleton />
      ) : venues.length === 0 ? (
        <EmptyState title="Площадок ещё нет" description="Добавьте первую кнопкой «+»" icon={MapPin} />
      ) : (
        <div className={reveal ? "anim-stagger" : undefined}>
          {venues.map((v) => (
            <div key={v.id} className="flex items-center gap-1 border-b border-border/70 last:border-b-0">
              <div className="min-w-0 flex-1 [&>*]:border-b-0">
                <ListRow
                  onClick={() => openForm(v)}
                  title={v.name}
                  subtitle={
                    [
                      v.address,
                      v.hourly_price != null ? `${formatMoney(v.hourly_price, v.currency)} / час` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "Без адреса"
                  }
                />
              </div>
              {v.map_url && (
                <Button asChild variant="secondary" size="icon">
                  <a href={v.map_url} target="_blank" rel="noreferrer noopener" aria-label={`${v.name}: на карте`} title="Открыть карту">
                    <MapPin />
                  </a>
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      <VenueFormModal
        isOpen={formOpen}
        initialValue={editing}
        onClose={() => setFormOpen(false)}
        onSubmit={handleSubmit}
        onDelete={
          editing
            ? () => {
                setFormOpen(false);
                setConfirmTarget(editing);
              }
            : undefined
        }
      />

      <ConfirmDialog
        isOpen={confirmTarget != null}
        title="Удалить площадку?"
        description={confirmTarget?.name}
        destructive
        confirmLabel="Удалить"
        onConfirm={async () => {
          if (confirmTarget) await handleDelete(confirmTarget);
        }}
        onClose={() => setConfirmTarget(null)}
      />
    </PageContainer>
  );
}
