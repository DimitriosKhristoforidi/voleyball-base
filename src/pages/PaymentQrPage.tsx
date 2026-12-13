import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ImageUp, QrCode, Trash2 } from "lucide-react";
import { Banner, Button, ButtonStack, Card, ConfirmDialog, EmptyState, ScreenHeader } from "@/components/ui";
import { PageContainer } from "@/components/layout/PageContainer";
import { PaymentQrSkeleton } from "@/components/skeletons/ScreenSkeletons";
import { prepareQrImage } from "@/lib/qrImage";
import { paymentQrService, type PaymentQr } from "@/services/paymentQrService";
import { usePaymentQr } from "@/queries/adminQueries";
import { qk } from "@/queries/keys";

/** /qr — the signed-in admin's own payment QR for the reminder «С QR». */
export default function PaymentQrPage() {
  const client = useQueryClient();
  const query = usePaymentQr();
  const qr = query.isPending && !query.isError ? undefined : (query.data ?? null);
  const setQr = (value: PaymentQr | null) => client.setQueryData(qk.paymentQr, value);
  const loadError = query.error instanceof Error ? query.error.message : null;
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setNotice(null);
    setUploading(true);
    try {
      const saved = await paymentQrService.upload(await prepareQrImage(file));
      setQr(saved);
      setNotice("QR-код сохранён");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сохранить QR-код");
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
    }
  }

  const header = <ScreenHeader back="/" title="Мой QR-код" subtitle="Уходит в группу с напоминанием «С QR»" />;
  if (qr === undefined) {
    return (
      <PageContainer narrow>
        {header}
        <PaymentQrSkeleton />
      </PageContainer>
    );
  }

  const pick = () => input.current?.click();

  return (
    <PageContainer narrow>
      {header}
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      {(error ?? loadError) && <Banner tone="danger" className="mb-3">{error ?? loadError}</Banner>}
      {notice && <Banner tone="success" className="mb-3">{notice}</Banner>}
      {qr ? (
        <Card className="flex flex-col items-center gap-4">
          <img
            src={qr.url}
            alt="Мой QR-код для оплаты"
            className="aspect-square w-full max-w-[280px] rounded-2xl bg-white object-contain"
          />
          <ButtonStack className="w-full">
            <Button variant="secondary" className="bg-background hover:bg-border" loading={uploading} onClick={pick}>
              <ImageUp />
              Заменить
            </Button>
            <Button variant="ghost" disabled={uploading} onClick={() => setConfirmDelete(true)}>
              <Trash2 />
              Удалить
            </Button>
          </ButtonStack>
        </Card>
      ) : (
        <EmptyState
          icon={QrCode}
          title="QR-кода пока нет"
          description="Загрузите картинку с QR для оплаты: её получит группа, когда вы отправите напоминание «С QR»."
          action={
            <Button loading={uploading} onClick={pick}>
              <ImageUp />
              Загрузить QR
            </Button>
          }
        />
      )}
      <ConfirmDialog
        isOpen={confirmDelete}
        title="Удалить QR-код?"
        description="Напоминание «С QR» не отправится, пока вы не загрузите новый."
        confirmLabel="Удалить"
        destructive
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setError(null);
          setNotice(null);
          try {
            await paymentQrService.remove();
            setQr(null);
          } catch (e) {
            setError(e instanceof Error ? e.message : "Не удалось удалить QR-код");
          }
        }}
      />
    </PageContainer>
  );
}
