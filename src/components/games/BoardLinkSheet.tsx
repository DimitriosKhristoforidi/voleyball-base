import { Copy, RefreshCw } from "lucide-react";
import { useState } from "react";
import { AppModal, Button, ButtonStack, ConfirmDialog, QrCode } from "@/components/ui";
import { getBoardUrl } from "@/lib/publicGameUrl";

interface BoardLinkSheetProps {
  isOpen: boolean;
  /** Current link token; null when none was issued. */
  token: string | null;
  onIssue: () => Promise<string>;
  onClose: () => void;
}

/** «Табло на вечер»: QR and link anyone can keep score with, no sign-in. */
export function BoardLinkSheet({ isOpen, token, onIssue, onClose }: BoardLinkSheetProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [askNew, setAskNew] = useState(false);
  const url = token ? getBoardUrl(token) : null;

  async function issue() {
    setBusy(true);
    setError(null);
    try {
      await onIssue();
      setCopied(false);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Не удалось создать ссылку");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setError("Не удалось скопировать — выделите ссылку вручную");
    }
  }

  return (
    <AppModal isOpen={isOpen} onOpenChange={(open) => !open && onClose()} title="Табло на вечер" size="sm">
      <p className="text-sm text-muted">
        По этой ссылке любой без входа начнёт партию и поведёт счёт. Работает в день игры до 06:00 следующего дня.
      </p>
      {url ? (
        <div className="mt-4 flex flex-col items-center gap-3">
          <QrCode value={url} label="QR табло" size={208} />
          <p className="w-full break-all rounded-xl bg-surface-secondary px-3 py-2 text-center text-sm select-all">{url}</p>
          <ButtonStack className="w-full">
            <Button onClick={() => void copy()}>
              <Copy />
              {copied ? "Скопировано" : "Скопировать ссылку"}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setAskNew(true)}>
              <RefreshCw />
              Новая ссылка
            </Button>
          </ButtonStack>
        </div>
      ) : (
        <Button className="mt-4 w-full" disabled={busy} onClick={() => void issue()}>
          Создать ссылку
        </Button>
      )}
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      <ConfirmDialog
        isOpen={askNew}
        title="Выпустить новую ссылку?"
        description="Старая ссылка и её QR перестанут работать."
        confirmLabel="Выпустить новую"
        onConfirm={issue}
        onClose={() => setAskNew(false)}
      />
    </AppModal>
  );
}
