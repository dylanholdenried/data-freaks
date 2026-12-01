// Browser-side error reporting (Sentry). Off unless NEXT_PUBLIC_SENTRY_DSN is set.
// Reports go to our own /monitoring route (no new outside domain in the CSP) and
// pass through the privacy filter in lib/sentry/scrub.ts first.
import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/sentry/scrub";

Sentry.init({
  ...sentryOptions(),
  // No per-visit session pings: only real errors are sent.
  integrations: (defaults) => defaults.filter((i) => i.name !== "BrowserSession"),
});
