import { useCallback, useEffect, useState } from "react";
import { MapPin, Plus } from "lucide-react";
import { LoadingState } from "@/components/common/LoadingState";
import { EmptyState } from "@/components/common/EmptyState";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ListRow } from "@/components/common/ListRow";
import { RoundButton, ScreenHeader } from "@/components/common/ScreenHeader";
import { PageContainer } from "@/components/layout/PageContainer";
import { VenueFormModal } from "@/components/venues/VenueFormModal";
import { venuesService } from "@/services/venuesService";
import { formatMoney } from "@/lib/roster";
import type { Venue, VenueInsert } from "@/types/domain";

export default function VenuesPage() {
  const [venues, setVenues] = useState<Venue[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Venue | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<Venue | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      setVenues(await venuesService.list());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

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

  if (loading) return <LoadingState />;

  return (
    <PageContainer narrow>
      <ScreenHeader
        title="Площадки"
        actions={
          <RoundButton label="Новая площадка" primary onClick={() => openForm(null)}>
            <Plus className="size-5" />
          </RoundButton>
        }
      />

      {error && (
        <div className="mb-3 rounded-2xl bg-danger-soft px-4 py-3 text-sm text-danger-soft-foreground">
          {error}
        </div>
      )}

      {venues.length === 0 ? (
        <EmptyState title="Площадок ещё нет" description="Добавьте первую кнопкой «+»" icon="📍" />
      ) : (
        <div>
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
                <a
                  href={v.map_url}
                  target="_blank"
                  rel="noreferrer noopener"
                  aria-label={`${v.name}: на карте`}
                  title="Открыть карту"
                  className="flex size-11 shrink-0 items-center justify-center rounded-full bg-surface-secondary text-foreground"
                >
                  <MapPin className="size-[18px]" />
                </a>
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
