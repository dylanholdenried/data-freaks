import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IS_DEMO } from "@/lib/demo";
import ProfitSimulatorClient from "../profit-simulator/ProfitSimulatorClient";

export const metadata: Metadata = { title: "Software Value" };

/**
 * Demo site only (Dylan, 12/18): for dealers who buy with their own team. How many more cars a month
 * the software lets that team buy, and the return on those cars against the software's cost (no
 * per-car fee). Same math and layout as the Profit Simulator. The live site answers 404.
 */
export default function SoftwareValuePage() {
  if (!IS_DEMO) notFound();
  return <ProfitSimulatorClient variant="software" />;
}
