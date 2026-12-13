import { describe, expect, it } from "vitest";
import { botConfirmLink } from "./identity";

describe("botConfirmLink", () => {
  it("builds the t.me link", () => {
    expect(botConfirmLink("abc", "vb_bot")).toBe("https://t.me/vb_bot?start=me_abc");
    expect(botConfirmLink("abc", "@vb_bot")).toBe("https://t.me/vb_bot?start=me_abc");
  });
  it("is null without a bot name", () => {
    expect(botConfirmLink("abc", undefined)).toBeNull();
    expect(botConfirmLink("abc", "")).toBeNull();
  });
});
