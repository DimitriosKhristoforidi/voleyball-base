import { useEffect, useState } from "react";
import { FileWarning } from "lucide-react";
import { Skeleton } from "@/components/ui";
import { cn } from "@/lib/utils";
import { receiptsService } from "@/services/receiptsService";

interface ReceiptImageProps {
  receiptId: string;
  className?: string;
  onClick?: () => void;
}

/** The receipt file from Telegram: picture or PDF. The blob URL is freed on unmount. */
export function ReceiptImage({ receiptId, className, onClick }: ReceiptImageProps) {
  const [file, setFile] = useState<{ url: string; pdf: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let url: string | null = null;
    let alive = true;
    setFile(null);
    setError(null);
    receiptsService
      .image(receiptId)
      .then((blob) => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setFile({ url, pdf: blob.type === "application/pdf" });
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Не удалось загрузить чек"));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [receiptId]);

  const box = cn("w-full rounded-2xl bg-white", className);
  if (error) {
    return (
      <div className={cn(box, "flex flex-col items-center justify-center gap-2 bg-surface-secondary p-6 text-center text-sm text-muted")}>
        <FileWarning className="size-6" />
        {error}
      </div>
    );
  }
  if (!file) return <Skeleton className={cn(box, "aspect-[3/4]")} />;
  if (file.pdf) {
    return (
      // The height limit goes on the document itself: on the wrapper the PDF spilled over the buttons.
      <div className="flex w-full flex-col gap-2">
        <object data={file.url} type="application/pdf" className={cn(box, "aspect-[3/4]")} aria-label="Чек (PDF)" />
        <a href={file.url} target="_blank" rel="noreferrer" className="text-center text-sm underline underline-offset-4">
          Открыть PDF
        </a>
      </div>
    );
  }
  const img = <img src={file.url} alt="Чек об оплате" className={cn(box, "object-contain")} />;
  return onClick ? (
    <button type="button" onClick={onClick} aria-label="Открыть чек" className="block w-full">
      {img}
    </button>
  ) : (
    img
  );
}
