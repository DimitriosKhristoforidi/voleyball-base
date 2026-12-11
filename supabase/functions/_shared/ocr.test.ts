import { describe, expect, it, vi } from "vitest";
import { ocrSpace } from "./ocr";

const bytes = new Uint8Array([1, 2, 3]);
const ok = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

describe("ocrSpace", () => {
  it("joins the text of all parsed pages and sends Russian + the key", async () => {
    const f = ok({ IsErroredOnProcessing: false, ParsedResults: [{ ParsedText: "Сумма 480" }, { ParsedText: "сом" }] });
    expect(await ocrSpace(bytes, "image/jpeg", "KEY", f)).toEqual({ text: "Сумма 480\nсом" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.ocr.space/parse/image");
    const form = init.body as FormData;
    expect(form.get("apikey")).toBe("KEY");
    expect(form.get("language")).toBe("rus");
    expect(form.get("file")).toBeInstanceOf(Blob);
  });

  it("pdf is sent with filetype PDF", async () => {
    const f = ok({ IsErroredOnProcessing: false, ParsedResults: [{ ParsedText: "x" }] });
    await ocrSpace(bytes, "application/pdf", "KEY", f);
    expect(((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as FormData).get("filetype")).toBe("PDF");
  });

  it("processing error → error", async () => {
    const r = await ocrSpace(bytes, "image/jpeg", "KEY", ok({ IsErroredOnProcessing: true, ErrorMessage: ["bad image"] }));
    expect(r).toEqual({ error: "OCR: bad image" });
  });

  it("HTTP error → error", async () => {
    expect(await ocrSpace(bytes, "image/jpeg", "KEY", ok({}, 500))).toEqual({ error: "OCR: HTTP 500" });
  });

  it("no key → error without a request", async () => {
    const f = ok({});
    expect(await ocrSpace(bytes, "image/jpeg", undefined, f)).toEqual({ error: "нет ключа OCR" });
    expect(f).not.toHaveBeenCalled();
  });

  it("file over 1 MB → error without a request", async () => {
    const f = ok({});
    expect(await ocrSpace(new Uint8Array(1_000_001), "image/jpeg", "KEY", f)).toEqual({ error: "файл больше 1 МБ" });
    expect(f).not.toHaveBeenCalled();
  });
});
