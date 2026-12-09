import { describe, expect, it } from "vitest";
import { contentDisposition, parseRange } from "./http";

describe("parseRange", () => {
  it("returns null without a header", () => {
    expect(parseRange(null, 100)).toBeNull();
  });

  it("parses a closed range", () => {
    expect(parseRange("bytes=0-49", 100)).toEqual({ start: 0, end: 49 });
  });

  it("parses an open-ended range", () => {
    expect(parseRange("bytes=50-", 100)).toEqual({ start: 50, end: 99 });
  });

  it("parses a suffix range", () => {
    expect(parseRange("bytes=-10", 100)).toEqual({ start: 90, end: 99 });
  });

  it("clamps an end beyond the file size", () => {
    expect(parseRange("bytes=90-999", 100)).toEqual({ start: 90, end: 99 });
  });

  it("rejects a start beyond the file size", () => {
    expect(parseRange("bytes=100-", 100)).toBeNull();
  });

  it("rejects inverted ranges", () => {
    expect(parseRange("bytes=80-10", 100)).toBeNull();
  });

  it("rejects non-byte units", () => {
    expect(parseRange("items=0-10", 100)).toBeNull();
  });
});

describe("contentDisposition", () => {
  it("keeps an ascii name readable and adds an rfc5987 form", () => {
    const header = contentDisposition("cat.png", "inline");
    expect(header).toContain('filename="cat.png"');
    expect(header).toContain("filename*=UTF-8''cat.png");
  });

  it("encodes a chinese filename for the fallback and the rfc5987 form", () => {
    const header = contentDisposition("波波 表情(1).gif", "attachment");
    expect(header.startsWith("attachment;")).toBe(true);
    expect(header).toContain("filename*=UTF-8''%E6%B3%A2%E6%B3%A2%20%E8%A1%A8%E6%83%85(1).gif");
  });

  it("never leaks a quote into the quoted-string form", () => {
    const header = contentDisposition('a"b.png', "attachment");
    expect(header).toContain('filename="a_b.png"');
  });
});
