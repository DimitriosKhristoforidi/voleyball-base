import { Link } from "react-router-dom";
import { AppModal, Banner, Button } from "@/components/ui";

interface TelegramPreviewModalProps {
  isOpen: boolean;
  title: string;
  text: string;
  pending?: boolean;
  /** Reminder «С QR»: the sender's QR (url), or null when they have none yet. */
  photo?: { url: string | null };
  onClose: () => void;
  onConfirm: () => void;
}

/** Shows the exact group message and sends only on the second tap. */
export function TelegramPreviewModal({
  isOpen,
  title,
  text,
  pending,
  photo,
  onClose,
  onConfirm,
}: TelegramPreviewModalProps) {
  return (
    <AppModal
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
      title={title}
      size="md"
      isDismissable={!pending}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Отмена
          </Button>
          <Button
            variant="primary"
            loading={pending}
            disabled={photo != null && !photo.url}
            onClick={onConfirm}
          >
            Отправить в группу
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted">Так сообщение увидят в группе.</p>
      {photo && !photo.url && (
        <Banner tone="danger" className="mt-3">
          У вас ещё нет QR-кода.{" "}
          <Link to="/qr" className="font-semibold underline">
            Добавить
          </Link>
        </Banner>
      )}
      {photo?.url && (
        <img
          src={photo.url}
          alt="Ваш QR-код"
          className="mt-3 aspect-square w-40 rounded-2xl bg-white object-contain"
        />
      )}
      <pre className="mt-3 max-h-[50vh] overflow-auto whitespace-pre-wrap rounded-2xl bg-surface-secondary p-4 font-sans text-[15px] leading-relaxed">
        {text}
      </pre>
    </AppModal>
  );
}
