import { afterEach, describe, expect, it, vi } from "vitest";
import { botConfirmLink } from "./identity";

describe("botConfirmLink", () => {
  it("builds the t.me link", () => {
    expect(botConfirmLink("abc", "vb_bot")).toBe("https://t.me/vb_bot?start=me_abc");
    expect(botConfirmLink("abc", "@vb_bot")).toBe("https://t.me/vb_bot?start=me_abc");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });
  it("is null without a bot name", () => {
    vi.stubEnv("VITE_TELEGRAM_BOT_USERNAME", "");
    expect(botConfirmLink("abc", undefined)).toBeNull();
    expect(botConfirmLink("abc", "")).toBeNull();
  });
});
