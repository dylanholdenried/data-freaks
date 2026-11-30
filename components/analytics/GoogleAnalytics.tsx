import Script from "next/script";

function isValidMeasurementId(id: string): boolean {
  return /^G-[A-Z0-9]+$/i.test(id);
}

/**
 * Google Analytics (GA4), for PUBLIC MARKETING PAGES ONLY.
 *
 * Included only by the marketing pages (/, /20-group-offer, /demo, /signup). Never on
 * login, password, MFA, auth callback, /app or /admin pages, so GA can't capture reset
 * links, emails or dealer screens. The URL sent to Google is stripped of its query string
 * and hash. Reads NEXT_PUBLIC_GA_MEASUREMENT_ID; renders nothing when it's not set.
 * Server-rendered so Google's site checker sees the tag in the HTML.
 */
export default function GoogleAnalytics() {
  const id = (process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID ?? "").trim();
  if (!id || !isValidMeasurementId(id)) return null;

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`}
        strategy="afterInteractive"
      />
      <Script id="google-analytics" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', ${JSON.stringify(id)}, {
            page_location: window.location.origin + window.location.pathname
          });
        `}
      </Script>
    </>
  );
}
