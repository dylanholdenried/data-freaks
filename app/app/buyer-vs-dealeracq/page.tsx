import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IS_DEMO } from "@/lib/demo";
import BuyerVsDealerAcqClient from "./BuyerVsDealerAcqClient";

export const metadata: Metadata = { title: "Buyer vs DealerACQ" };

/**
 * Demo site only (Dylan, 12/18): what an in-house buyer really costs against DealerACQ's purchase
 * fee. Pure math in the browser; nothing is read or saved.
 *
 * Hidden for now (Dylan, 12/18): out of the menu and 404 everywhere until it's reworked (ROADMAP.md).
 * Set BUYER_PAGE_ON to true to bring it back, with its menu links in AppSidebarNav and AppMobileMenu.
 */
const BUYER_PAGE_ON = false;

export default function BuyerVsDealerAcqPage() {
  if (!IS_DEMO || !BUYER_PAGE_ON) notFound();
  return <BuyerVsDealerAcqClient />;
}
