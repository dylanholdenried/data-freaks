import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IS_DEMO } from "@/lib/demo";
import ProfitSimulatorClient from "./ProfitSimulatorClient";

export const metadata: Metadata = { title: "Profit Simulator" };

/**
 * Demo site only (Dylan, 12/18): a prospect types in their numbers and sees what DealerACQ could
 * add. The live site answers 404. Pure math in the browser; nothing is read or saved.
 */
export default function ProfitSimulatorPage() {
  if (!IS_DEMO) notFound();
  return <ProfitSimulatorClient />;
}
