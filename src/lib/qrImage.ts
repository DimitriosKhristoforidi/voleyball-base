/** Preparing a payment QR picture for upload: JPEG/PNG up to 5 MB. */

export const QR_MAX_BYTES = 5 * 1024 * 1024;
const MAX_SIDE = 2000;

/** Scale (w, h) down so the longer side is at most `max`; never up. */
export function fitWithin(w: number, h: number, max = MAX_SIDE): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.round(w * k), h: Math.round(h * k) };
}

/** File name extension for an uploadable type. */
export function qrExtension(type: string): "png" | "jpg" {
  return type === "image/png" ? "png" : "jpg";
}

/** JPEG/PNG within the limit go as is (QR stays sharp); anything else is re-encoded to JPEG. */
export function needsReencode(file: { type: string; size: number }): boolean {
  return !(file.type === "image/jpeg" || file.type === "image/png") || file.size > QR_MAX_BYTES;
}

export async function prepareQrImage(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Выберите картинку с QR-кодом");
  if (!needsReencode(file)) return file;
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("Не удалось открыть картинку. Сохраните QR как JPG или PNG");
  });
  const { w, h } = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Не удалось обработать картинку");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) throw new Error("Не удалось обработать картинку");
  if (blob.size > QR_MAX_BYTES) throw new Error("Картинка слишком большая, нужна до 5 МБ");
  return blob;
}
