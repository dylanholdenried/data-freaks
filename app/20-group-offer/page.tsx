import type { Metadata } from "next";
import { archivo, ibmPlexMono, inter } from "@/lib/da-fonts";
import GoogleAnalytics from "@/components/analytics/GoogleAnalytics";
import { AppTour } from "./components/AppTour";
import { BottomCta } from "./components/BottomCta";
import { Faq } from "./components/Faq";
import { Hero } from "./components/Hero";
import { StickyHeader } from "./components/StickyHeader";
import { Thesis } from "./components/Thesis";

export const metadata: Metadata = {
  title: "20 Group | DealerACQ",
  robots: { index: false, follow: false },
};

export default function TwentyGroupOfferPage() {
  return (
    <div
      className={`da-landing overflow-x-hidden ${archivo.variable} ${inter.variable} ${ibmPlexMono.variable}`}
    >
      <StickyHeader />
      <Hero />
      <AppTour />
      <Thesis />
      <Faq />
      <BottomCta />
      <GoogleAnalytics />
    </div>
  );
}
