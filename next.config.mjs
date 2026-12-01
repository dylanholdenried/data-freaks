import { withSentryConfig } from "@sentry/nextjs/config";

/**
 * Content Security Policy: which sources the browser may load scripts, styles, images
 * and network requests from. Blocks injected third-party scripts, other sites framing
 * DealerACQ (clickjacking), plugins, and form posts to other domains.
 *
 * - All Supabase traffic goes through our own /sb proxy, so connect-src stays 'self'.
 * - Google Analytics (marketing pages only) needs googletagmanager + google-analytics.
 * - 'unsafe-inline' for scripts/styles is required by Next.js 14 App Router inline
 *   bootstrap scripts without per-request nonces; external scripts are still blocked.
 * - Production only: `next dev` relies on eval for hot reload.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://www.google-analytics.com https://www.googletagmanager.com",
  "font-src 'self' data:",
  "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "upgrade-insecure-requests",
].join("; ");

const isProd = process.env.NODE_ENV === "production";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    // Loads instrumentation.ts (server-side error reporting). Built in from Next 15.
    instrumentationHook: true,
    // Always refetch dynamic page data on client navigation. Deals are logged by
    // many users at once, so reusing a cached RSC payload shows stale registries.
    staleTimes: {
      dynamic: 0,
    },
  },
  async rewrites() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!supabaseUrl) return [];
    // Browser Supabase traffic goes through our domain (see lib/supabase/client.ts)
    // so networks that block *.supabase.co can still log deals.
    return [
      {
        source: "/sb/:path*",
        destination: `${supabaseUrl.replace(/\/$/, "")}/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          ...(isProd ? [{ key: "Content-Security-Policy", value: contentSecurityPolicy }] : []),
        ],
      },
    ];
  },
};

// Error reporting (Sentry). Without NEXT_PUBLIC_SENTRY_DSN nothing is sent anywhere.
// Browser reports go through our own /monitoring route, so the CSP needs no new domain.
export default withSentryConfig(nextConfig, {
  tunnelRoute: "/monitoring",
  silent: true,
  telemetry: false,
  // Readable stack traces need a Sentry auth token at build time; optional.
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  authToken: process.env.SENTRY_AUTH_TOKEN,
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  webpack: { treeshake: { removeDebugLogging: true, removeTracing: true } },
});
