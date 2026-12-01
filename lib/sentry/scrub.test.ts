import { describe, expect, it } from "vitest";
import { scrubEvent, sentryOptions, stripQuery } from "./scrub";

describe("stripQuery", () => {
  it("removes query strings and fragments", () => {
    expect(stripQuery("https://www.dealeracq.com/sign-in-link?token=abc123#x")).toBe(
      "https://www.dealeracq.com/sign-in-link"
    );
    expect(stripQuery("/verify-email?token=secret")).toBe("/verify-email");
    expect(stripQuery("/app/deals")).toBe("/app/deals");
  });
});

describe("scrubEvent: error reports carry no dealer data or secrets", () => {
  const raw = () => ({
    message: "boom",
    sdk: { name: "sentry.javascript.nextjs", settings: { infer_ip: "auto" } },
    transaction: "/set-password?code=onetime",
    user: { id: "u1", email: "dealer@example.com", ip_address: "1.2.3.4" },
    server_name: "host",
    extra: { deal: { customer: "Jane Doe" } },
    request: {
      url: "https://www.dealeracq.com/verify-email?token=secret",
      cookies: { "sb-auth-token": "jwt" },
      headers: { Authorization: "Bearer jwt", cookie: "x" },
      data: { stock_number: "A123", customer_last_name: "Doe" },
      query_string: "token=secret",
      env: { REMOTE_ADDR: "1.2.3.4" },
    },
    contexts: { os: { name: "Windows" }, profile: { id: "p" } },
    breadcrumbs: [
      { category: "console", message: "deal saved for Jane Doe" },
      { category: "ui.input", message: "input[name=password]" },
      { category: "fetch", data: { url: "/sb/rest/v1/deals?customer=eq.Doe", method: "GET", status_code: 200, body: "x" } },
      { category: "navigation", data: { from: "/login?next=/app", to: "/app/deals?q=Doe" } },
      { category: "ui.click", message: "button.save" },
    ],
  });

  it("drops user, cookies, headers, bodies and extra data", () => {
    const e = scrubEvent(raw()) as any;
    expect(e.user).toBeUndefined();
    expect(e.server_name).toBeUndefined();
    expect(e.extra).toBeUndefined();
    expect(e.request).toEqual({ url: "https://www.dealeracq.com/verify-email" });
    expect(e.contexts).toEqual({ os: { name: "Windows" } });
    expect(e.transaction).toBe("/set-password");
    expect(e.message).toBe("boom");
    expect(e.sdk.settings.infer_ip).toBe("never");
  });

  it("drops console and typing breadcrumbs and strips tokens from URLs", () => {
    const e = scrubEvent(raw()) as any;
    expect(e.breadcrumbs).toEqual([
      { category: "fetch", data: { url: "/sb/rest/v1/deals", method: "GET", status_code: 200 } },
      { category: "navigation", data: { from: "/login", to: "/app/deals" } },
      { category: "ui.click", message: "button.save" },
    ]);
  });

  it("nothing in the scrubbed event mentions the customer, token or JWT", () => {
    const text = JSON.stringify(scrubEvent(raw()));
    for (const secret of ["Doe", "secret", "jwt", "onetime", "dealer@example.com", "1.2.3.4", "A123"]) {
      expect(text).not.toContain(secret);
    }
  });
});

describe("sentryOptions", () => {
  it("is switched off when no DSN is configured", () => {
    const prev = process.env.NEXT_PUBLIC_SENTRY_DSN;
    delete process.env.NEXT_PUBLIC_SENTRY_DSN;
    const o = sentryOptions();
    expect(o.enabled).toBe(false);
    expect(o.sendDefaultPii).toBe(false);
    expect(o.tracesSampleRate).toBe(0);
    expect(o.dataCollection).toMatchObject({ userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false, databaseQueryData: false, stackFrameVariables: false });
    if (prev !== undefined) process.env.NEXT_PUBLIC_SENTRY_DSN = prev;
  });
});
