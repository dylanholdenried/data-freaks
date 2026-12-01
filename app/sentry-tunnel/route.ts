// Sentry's tunnel for browser error reports on Vercel. Without this file,
// withSentryConfig writes an untyped route.js during Vercel builds, which fails
// Next's type check. It forwards Sentry envelopes only for our own DSN and never
// passes on the visitor's request headers (such as cookies).
export { POST } from "@sentry/nextjs/tunnel";
