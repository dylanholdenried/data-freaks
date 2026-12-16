import { describe, expect, it } from "vitest";
import { parseAcquireStartDate } from "./start-date";

describe("parseAcquireStartDate", () => {
  it("blank means not started", () => {
    expect(parseAcquireStartDate(null)).toBeNull();
    expect(parseAcquireStartDate("  ")).toBeNull();
  });
  it("keeps a real date", () => {
    expect(parseAcquireStartDate("2026-08-01")).toBe("2026-08-01");
    expect(parseAcquireStartDate(" 2028-02-29 ")).toBe("2028-02-29");
  });
  it("refuses anything else", () => {
    expect(() => parseAcquireStartDate("08/01/2026")).toThrow();
    expect(() => parseAcquireStartDate("2026-02-30")).toThrow();
    expect(() => parseAcquireStartDate("1999-01-01")).toThrow();
  });
});
