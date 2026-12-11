import { describe, expect, it } from "vitest";
import { pickReceiptFile } from "./telegram-file";

const size = (n: number, bytes?: number) => ({ file_id: `f${n}`, file_unique_id: `u${n}`, width: n, height: n, file_size: bytes });

describe("pickReceiptFile", () => {
  it("photo: the biggest size that is at most 1 MB", () => {
    expect(pickReceiptFile({ photo: [size(90, 2_000), size(800, 90_000), size(1280, 700_000), size(2560, 1_400_000)] }))
      .toEqual({ file_id: "f1280", file_unique_id: "u1280", mime: "image/jpeg", size: 700_000 });
  });

  it("photo without sizes: the largest one", () => {
    expect(pickReceiptFile({ photo: [size(90), size(800)] })).toMatchObject({ file_id: "f800", size: null });
  });

  it("documents: jpeg, png and pdf only", () => {
    const doc = (mime_type: string) => ({ document: { file_id: "d", file_unique_id: "du", mime_type, file_size: 5000 } });
    expect(pickReceiptFile(doc("application/pdf"))).toEqual({ file_id: "d", file_unique_id: "du", mime: "application/pdf", size: 5000 });
    expect(pickReceiptFile(doc("image/png"))).toMatchObject({ mime: "image/png" });
    expect(pickReceiptFile(doc("application/vnd.openxmlformats-officedocument.wordprocessingml.document"))).toBeNull();
    expect(pickReceiptFile(doc("video/mp4"))).toBeNull();
  });

  it("nothing to read → null", () => {
    expect(pickReceiptFile({})).toBeNull();
  });
});
