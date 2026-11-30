import { describe, expect, it } from "vitest";
import { FRESH_SIGN_IN_MS, isFreshSignIn } from "./fresh-sign-in";

const NOW = Date.parse("2026-11-30T23:00:00Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe("isFreshSignIn", () => {
  it("accepts a sign-in a few seconds ago (retry after a rejected password)", () => {
    expect(isFreshSignIn(ago(12_000), NOW)).toBe(true);
  });

  it("accepts right up to the window edge", () => {
    expect(isFreshSignIn(ago(FRESH_SIGN_IN_MS), NOW)).toBe(true);
  });

  it("rejects an old session", () => {
    expect(isFreshSignIn(ago(FRESH_SIGN_IN_MS + 1), NOW)).toBe(false);
    expect(isFreshSignIn(ago(24 * 60 * 60_000), NOW)).toBe(false);
  });

  it("rejects missing or unparseable timestamps", () => {
    expect(isFreshSignIn(null, NOW)).toBe(false);
    expect(isFreshSignIn(undefined, NOW)).toBe(false);
    expect(isFreshSignIn("not a date", NOW)).toBe(false);
  });

  it("tolerates small clock skew but not timestamps far in the future", () => {
    expect(isFreshSignIn(ago(-30_000), NOW)).toBe(true);
    expect(isFreshSignIn(ago(-5 * 60_000), NOW)).toBe(false);
  });
});
