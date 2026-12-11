// Receipt files from Telegram messages: which file to read and how to fetch it.
import type { Api } from "npm:grammy@^1.34.0";

export const OCR_MAX_BYTES = 1_000_000;

export interface ReceiptFile {
  file_id: string;
  file_unique_id: string;
  mime: string;
  size: number | null;
}

interface PhotoSize { file_id: string; file_unique_id: string; width: number; height: number; file_size?: number }
interface Document { file_id: string; file_unique_id: string; mime_type?: string; file_size?: number }

const DOC_TYPES = new Set(["image/jpeg", "image/png", "application/pdf"]);

/**
 * Photo: the biggest size that fits the free OCR limit (1 MB); if Telegram gave
 * no sizes, the largest. Document: jpeg, png or pdf only. Otherwise null.
 */
export function pickReceiptFile(msg: { photo?: PhotoSize[]; document?: Document }): ReceiptFile | null {
  if (msg.photo && msg.photo.length > 0) {
    const bySize = [...msg.photo].sort((a, b) => a.width * a.height - b.width * b.height);
    const fitting = bySize.filter((p) => p.file_size != null && p.file_size <= OCR_MAX_BYTES);
    const p = fitting.length > 0 ? fitting[fitting.length - 1] : bySize[bySize.length - 1];
    return { file_id: p.file_id, file_unique_id: p.file_unique_id, mime: "image/jpeg", size: p.file_size ?? null };
  }
  const d = msg.document;
  if (d && d.mime_type && DOC_TYPES.has(d.mime_type)) {
    return { file_id: d.file_id, file_unique_id: d.file_unique_id, mime: d.mime_type, size: d.file_size ?? null };
  }
  return null;
}

/** Downloads a file the bot received (getFile → file URL). Throws when Telegram no longer has it. */
export async function downloadTelegramFile(
  token: string,
  api: Api,
  fileId: string,
): Promise<{ bytes: Uint8Array; mime: string | null }> {
  const file = await api.getFile(fileId);
  if (!file.file_path) throw new Error("Telegram: no file_path");
  const res = await fetch(`https://api.telegram.org/file/bot${token}/${file.file_path}`);
  if (!res.ok) throw new Error(`Telegram file: HTTP ${res.status}`);
  return { bytes: new Uint8Array(await res.arrayBuffer()), mime: res.headers.get("Content-Type") };
}
