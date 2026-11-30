import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSignInLink } from "./sign-in-link";

describe("buildSignInLink", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("points at our click-to-confirm page, never Supabase's GET /verify", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.dealeracq.com/");
    const link = buildSignInLink("abc123hash");
    const url = new URL(link);
    expect(url.origin).toBe("https://www.dealeracq.com");
    expect(url.pathname).toBe("/sign-in-link");
    expect(url.searchParams.get("token_hash")).toBe("abc123hash");
    expect(link).not.toMatch(/supabase\.co|\/verify/);
  });

  it("escapes the token safely", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://www.dealeracq.com");
    const url = new URL(buildSignInLink("a&b=c"));
    expect(url.searchParams.get("token_hash")).toBe("a&b=c");
  });
});
