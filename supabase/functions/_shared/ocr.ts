// Text of a receipt picture via OCR.space (free tier: files up to 1 MB).
import { OCR_MAX_BYTES } from "./telegram-file.ts";

const URL_OCR = "https://api.ocr.space/parse/image";
const TIMEOUT_MS = 15_000;

interface OcrResponse {
  IsErroredOnProcessing?: boolean;
  ErrorMessage?: string[] | string;
  ParsedResults?: { ParsedText?: string }[];
}

export async function ocrSpace(
  bytes: Uint8Array,
  mime: string,
  apiKey: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<{ text: string } | { error: string }> {
  if (!apiKey) return { error: "нет ключа OCR" };
  if (bytes.length > OCR_MAX_BYTES) return { error: "файл больше 1 МБ" };

  const form = new FormData();
  const ext = mime === "application/pdf" ? "pdf" : mime === "image/png" ? "png" : "jpg";
  form.append("file", new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }), `receipt.${ext}`);
  form.append("apikey", apiKey);
  form.append("language", "rus");
  form.append("OCREngine", "2");
  form.append("scale", "true");
  form.append("isTable", "false");
  if (mime === "application/pdf") form.append("filetype", "PDF");

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(URL_OCR, { method: "POST", body: form, signal: abort.signal });
    if (!res.ok) return { error: `OCR: HTTP ${res.status}` };
    const data = (await res.json()) as OcrResponse;
    if (data.IsErroredOnProcessing) {
      const msg = Array.isArray(data.ErrorMessage) ? data.ErrorMessage.join("; ") : data.ErrorMessage;
      return { error: `OCR: ${msg ?? "ошибка обработки"}` };
    }
    return { text: (data.ParsedResults ?? []).map((r) => r.ParsedText ?? "").join("\n").trim() };
  } catch (err) {
    return { error: `OCR: ${err instanceof Error ? err.message : String(err)}` };
  } finally {
    clearTimeout(timer);
  }
}
