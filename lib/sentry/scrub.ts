// Privacy filter for error reports sent to Sentry.
//
// Error reports must never carry dealer data, customer details, or sign-in secrets.
// Every event passes through scrubEvent() before it leaves the browser or server:
//  - no cookies, request headers, request bodies or signed-in user details;
//  - query strings removed from every URL (sign-in, invite and verification links
//    carry one-time tokens there);
//  - console messages and form/network payloads dropped from breadcrumbs.
// What remains: the error message, stack trace, page path, browser/OS and release.

type Dict = Record<string, unknown>;

/** "https://x.com/a/b?token=abc#h" → "https://x.com/a/b" (also for bare paths). */
export function stripQuery(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

function isDict(v: unknown): v is Dict {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const BLOCKED_BREADCRUMB_CATEGORIES = new Set(["console", "ui.input"]);

export function scrubEvent<T>(event: T): T {
  if (!isDict(event)) return event;
  const e = event as Dict;

  delete e.user;
  // Never let Sentry derive the visitor's IP address from the request.
  if (isDict(e.sdk)) e.sdk = { ...e.sdk, settings: { ...(isDict(e.sdk.settings) ? e.sdk.settings : {}), infer_ip: "never" } };
  delete e.server_name;

  if (isDict(e.request)) {
    const req = e.request;
    delete req.cookies;
    delete req.headers;
    delete req.data;
    delete req.query_string;
    delete req.env;
    if (typeof req.url === "string") req.url = stripQuery(req.url);
  }

  if (typeof e.transaction === "string") e.transaction = stripQuery(e.transaction);

  if (Array.isArray(e.breadcrumbs)) {
    e.breadcrumbs = e.breadcrumbs
      .filter((b) => !(isDict(b) && typeof b.category === "string" && BLOCKED_BREADCRUMB_CATEGORIES.has(b.category)))
      .map((b) => {
        if (!isDict(b)) return b;
        const crumb: Dict = { ...b };
        if (typeof crumb.message === "string" && /^https?:\/\//.test(crumb.message)) {
          crumb.message = stripQuery(crumb.message);
        }
        if (isDict(crumb.data)) {
          const data: Dict = {};
          for (const key of ["url", "from", "to", "method", "status_code"]) {
            const v = crumb.data[key];
            if (v === undefined) continue;
            data[key] = typeof v === "string" ? stripQuery(v) : v;
          }
          crumb.data = data;
        }
        return crumb;
      });
  }

  if (isDict(e.contexts)) {
    delete e.contexts.profile;
  }
  delete e.extra;

  return event;
}

/** Shared Sentry options. Sentry stays OFF unless NEXT_PUBLIC_SENTRY_DSN is set. */
export function sentryOptions() {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  return {
    dsn,
    enabled: Boolean(dsn) && process.env.NODE_ENV === "production",
    environment: process.env.VERCEL_ENV ?? process.env.NEXT_PUBLIC_VERCEL_ENV ?? "development",
    sendDefaultPii: false,
    // Sentry 11 collects these by default; every one is switched off. scrubEvent() above
    // is the second layer. stackFrameVariables would copy server-side variable values
    // (which can hold deal and customer data) into the report.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
    },
    // Errors only: no performance tracing, no session replay (stays in the free plan
    // and never records what's on a dealer's screen).
    tracesSampleRate: 0,
    beforeSend: scrubEvent,
    beforeSendTransaction: () => null,
  };
}
