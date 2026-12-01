// Server-side error reporting (Sentry). Off unless NEXT_PUBLIC_SENTRY_DSN is set.
// Privacy rules live in lib/sentry/scrub.ts.
import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/sentry/scrub";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" || process.env.NEXT_RUNTIME === "edge") {
    Sentry.init(sentryOptions());
  }
}

export const onRequestError = Sentry.captureRequestError;
