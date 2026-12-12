import { useEffect, useState } from "react";
import { AppInput, AppModal, Button } from "@/components/ui";
import type { GameTeam } from "@/types/domain";

interface RoundScoreSheetProps {
  isOpen: boolean;
  teamA: GameTeam;
  teamB: GameTeam;
  /** Current score when fixing a finished round. */
  initial?: [number, number];
  onSave: (scoreA: number, scoreB: number) => Promise<void>;
  onClose: () => void;
}

function parseScore(v: string): number | null {
  if (!/^\d{1,2}$/.test(v.trim())) return null;
  return Number(v);
}

/** Two numbers after a round, at the net: numeric keyboard, no draws. */
export function RoundScoreSheet({ isOpen, teamA, teamB, initial, onSave, onClose }: RoundScoreSheetProps) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [initA, initB] = initial ?? [null, null];
  useEffect(() => {
    if (!isOpen) return;
    setA(initA == null ? "" : String(initA));
    setB(initB == null ? "" : String(initB));
    setError(null);
  }, [isOpen, initA, initB]);

  async function save() {
    const sa = parseScore(a);
    const sb = parseScore(b);
    if (sa == null || sb == null || sa === sb) {
      setError("Счёт 0–99, ничьих не бывает");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(sa, sb);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось сохранить");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppModal
      isOpen={isOpen}
      onOpenChange={(open) => !open && onClose()}
      title="Счёт партии"
      size="sm"
      footer={
        <Button className="w-full" onClick={() => void save()} disabled={saving}>
          Сохранить
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <AppInput label={teamA.name} value={a} onChange={setA} inputMode="numeric" autoFocus className="h-14 text-center text-2xl font-semibold" />
        <AppInput label={teamB.name} value={b} onChange={setB} inputMode="numeric" className="h-14 text-center text-2xl font-semibold" />
      </div>
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
    </AppModal>
  );
}
