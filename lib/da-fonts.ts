import localFont from "next/font/local";

/**
 * DealerACQ fonts, self-hosted from lib/fonts (latin subset, from Fontsource,
 * SIL Open Font License, see lib/fonts/LICENSE-OFL.txt).
 *
 * These used to load from Google Fonts at build time (next/font/google), which
 * made Vercel builds fail whenever Google's response couldn't be parsed. Same font
 * families and weights, so pages look the same, with no build-time network call and
 * no Google request.
 *
 * Every page imports from here. Don't call localFont/next/font/google elsewhere.
 */

export const archivo = localFont({
  src: [
    { path: "./fonts/archivo-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/archivo-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/archivo-latin-700-normal.woff2", weight: "700", style: "normal" },
    { path: "./fonts/archivo-latin-800-normal.woff2", weight: "800", style: "normal" },
  ],
  variable: "--font-da-display",
  display: "swap",
  fallback: ["system-ui", "arial"],
});

/** Inter variable font (covers every weight, 100–900). */
export const inter = localFont({
  src: "./fonts/inter-latin-wght-normal.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--font-da-body",
  display: "swap",
  fallback: ["system-ui", "arial"],
});

export const ibmPlexMono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-da-mono",
  display: "swap",
  fallback: ["ui-monospace", "monospace"],
});

/** Inventory Command body font (same Inter file, its own CSS variable). */
export const icSans = localFont({
  src: "./fonts/inter-latin-wght-normal.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--ic-font-sans",
  display: "swap",
  fallback: ["system-ui", "arial"],
});

/** Inventory Command display font. */
export const icDisplay = localFont({
  src: [
    { path: "./fonts/barlow-condensed-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/barlow-condensed-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--ic-font-display",
  display: "swap",
  fallback: ["arial narrow", "system-ui", "arial"],
});

export const daFontVariables = `${archivo.variable} ${inter.variable} ${ibmPlexMono.variable}`;
