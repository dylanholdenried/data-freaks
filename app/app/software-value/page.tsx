import { notFound, redirect } from "next/navigation";
import { IS_DEMO } from "@/lib/demo";

/**
 * The Software Value page was folded into the Profit Simulator's step-by-step flow (Dylan, 12/18):
 * step 4 picks "You buy with our software". Old links land there. The live site answers 404.
 */
export default function SoftwareValuePage() {
  if (!IS_DEMO) notFound();
  redirect("/app/profit-simulator");
}
