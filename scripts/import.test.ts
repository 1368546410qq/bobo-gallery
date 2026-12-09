import { describe, expect, it } from "vitest";
import { deriveCreatedAt, parseArgs, parseTimestampStem } from "./import";

describe("parseTimestampStem", () => {
  it("reads a 13-digit stem as epoch milliseconds", () => {
    expect(parseTimestampStem("1764840007851.jpg")).toBe(1764840007851);
    expect(parseTimestampStem("1763090920652.png")).toBe(1763090920652);
  });

  it("ignores an explorer copy suffix", () => {
    expect(parseTimestampStem("1765855819050 (1).png")).toBe(1765855819050);
    expect(parseTimestampStem("1765855819050(2).png")).toBe(1765855819050);
  });

  it("rejects stems that are not exactly 13 digits", () => {
    expect(parseTimestampStem("176484000785.png")).toBeUndefined();
    expect(parseTimestampStem("17648400078510.jpg")).toBeUndefined();
    expect(parseTimestampStem("1tyh8i8bafbijjro63pc9fefhe(1).png")).toBeUndefined();
    expect(parseTimestampStem("photo.jpg")).toBeUndefined();
  });
});

describe("deriveCreatedAt", () => {
  it("prefers the file name timestamp", () => {
    expect(deriveCreatedAt("1764840007851.jpg", 1000)).toBe(1764840007851);
    expect(deriveCreatedAt("1765855819050 (1).gif", 0)).toBe(1765855819050);
  });

  it("falls back to the file mtime, floored to whole milliseconds", () => {
    expect(deriveCreatedAt("kn1xws8cairqjcr1ahe4wozytw.png", 1735689600123)).toBe(1735689600123);
    expect(deriveCreatedAt("7tqdmr6rojyi9qwqa6y4uidzmw(1).png", 1735689600123.789)).toBe(1735689600123);
  });
});

describe("parseArgs", () => {
  it("takes the source directory and the dry-run flag", () => {
    expect(parseArgs(["/src/dir"])).toEqual({ sourceDir: "/src/dir", dryRun: false });
    expect(parseArgs(["--dry-run", "/src/dir"])).toEqual({ sourceDir: "/src/dir", dryRun: true });
  });

  it("rejects a missing source directory or an unknown flag", () => {
    expect(() => parseArgs([])).toThrow(/usage/);
    expect(() => parseArgs(["--wat", "/src/dir"])).toThrow(/unknown flag/);
  });
});
