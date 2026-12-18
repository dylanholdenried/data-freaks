import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IS_DEMO } from "@/lib/demo";
import BuyerVsDealerAcqClient from "./BuyerVsDealerAcqClient";

export const metadata: Metadata = { title: "Buyer vs DealerACQ" };

/**
 * Demo site only (Dylan, 12/18): what an in-house buyer really costs against DealerACQ's purchase
 * fee. The live site answers 404. Pure math in the browser; nothing is read or saved.
 */
export default function BuyerVsDealerAcqPage() {
  if (!IS_DEMO) notFound();
  return <BuyerVsDealerAcqClient />;
}
