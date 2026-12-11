import { describe, expect, it } from "vitest";
import { publicStorageUrl } from "./telegram-send";

describe("publicStorageUrl", () => {
  it("encodes bucket and each path segment, keeps slashes", () => {
    expect(publicStorageUrl("https://x.supabase.co/", "Image", "photo_2026-06-04 22.21.47.jpeg"))
      .toBe("https://x.supabase.co/storage/v1/object/public/Image/photo_2026-06-04%2022.21.47.jpeg");
    expect(publicStorageUrl("https://x.supabase.co", "payment-qr", "u1/17.png"))
      .toBe("https://x.supabase.co/storage/v1/object/public/payment-qr/u1/17.png");
  });
});
