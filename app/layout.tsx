import "./globals.css";
import type { ReactNode } from "react";
import type { Metadata } from "next";
import DemoBanner from "@/components/demo/DemoBanner";
import { IS_DEMO, demoPointsAtProduction } from "@/lib/demo";

export const metadata: Metadata = {
  title: "DealerACQ — Acquisition intelligence for used car departments",
  description: "DealerACQ turns dealership sales logs into acquisition intelligence and cleaner KPIs.",
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
  },
  // The demo site must never show up in search results.
  ...(IS_DEMO ? { robots: { index: false, follow: false } } : {}),
};

export default function RootLayout({ children }: { children: ReactNode }) {
  if (demoPointsAtProduction()) {
    throw new Error("Demo mode is on but the site points at the production database. Refusing to run.");
  }
  return (
    <html lang="en">
      <body className="min-h-screen bg-background text-foreground">
        {IS_DEMO ? <DemoBanner /> : null}
        <div className="flex min-h-screen flex-col">
          <main className="flex-1">{children}</main>
          <footer className="border-t border-border bg-white">
            <div className="container flex flex-col gap-3 py-6 md:flex-row md:items-center md:justify-between">
              <p className="text-sm text-muted-foreground">
                © {new Date().getFullYear()} DealerACQ. All rights reserved.
              </p>
              {IS_DEMO ? null : (
              <div className="flex gap-2">
                <a
                  href="/demo"
                  className="text-sm font-medium text-primary hover:underline underline-offset-4"
                >
                  View Demo
                </a>
                <a
                  href="/signup"
                  className="text-sm font-medium text-primary hover:underline underline-offset-4"
                >
                  Sign up
                </a>
              </div>
              )}
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}

