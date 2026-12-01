"use client";

// Last-resort error page (an error in the root layout itself). Reports to Sentry.
import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "4rem 1.5rem", textAlign: "center" }}>
        <p>Something went wrong on our side. Your account and data are fine. Please reload the page.</p>
      </body>
    </html>
  );
}
