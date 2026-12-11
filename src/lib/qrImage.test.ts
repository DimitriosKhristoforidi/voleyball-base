import { describe, expect, it } from "vitest";
import { fitWithin, needsReencode, qrExtension, QR_MAX_BYTES } from "./qrImage";

describe("qrImage", () => {
  it("fitWithin scales the longer side down, never up", () => {
    expect(fitWithin(4000, 3000, 2000)).toEqual({ w: 2000, h: 1500 });
    expect(fitWithin(1000, 3000, 2000)).toEqual({ w: 667, h: 2000 });
    expect(fitWithin(800, 600, 2000)).toEqual({ w: 800, h: 600 });
  });

  it("small JPEG/PNG go as is, other formats and big files are re-encoded", () => {
    expect(needsReencode({ type: "image/png", size: 100_000 })).toBe(false);
    expect(needsReencode({ type: "image/jpeg", size: QR_MAX_BYTES })).toBe(false);
    expect(needsReencode({ type: "image/jpeg", size: QR_MAX_BYTES + 1 })).toBe(true);
    expect(needsReencode({ type: "image/heic", size: 100 })).toBe(true);
    expect(needsReencode({ type: "image/webp", size: 100 })).toBe(true);
  });

  it("extension follows the type", () => {
    expect(qrExtension("image/png")).toBe("png");
    expect(qrExtension("image/jpeg")).toBe("jpg");
  });
});
