import { isPlatformStaff } from "@/lib/roles";

/**
 * The demo site (demo.dealeracq.com) runs this same code with NEXT_PUBLIC_DEMO_MODE=1 and its
 * own Supabase project full of made-up data. Every demo-only behavior checks IS_DEMO, so the
 * live site (where the variable is not set) behaves exactly as before.
 */
export const IS_DEMO = process.env.NEXT_PUBLIC_DEMO_MODE === "1";

/** The production Supabase project. The demo must never point at it. */
export const PRODUCTION_SUPABASE_PROJECT_ID = "wcovtrhaynfvufwdcyjm";

/**
 * True when demo mode is on but the Supabase URL is the production database. The demo would
 * then show (and its reset would wipe) real dealer data, so the site refuses to run.
 */
export function demoPointsAtProduction(
  supabaseUrl: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL,
  demo: boolean = IS_DEMO
): boolean {
  return demo && (supabaseUrl ?? "").includes(PRODUCTION_SUPABASE_PROJECT_ID);
}

/**
 * Pricing Discipline and Acquire Performance / Cohort are staff-only on the live site. In the
 * demo, the group admin who runs the demo sees them too (Dylan, 12/15).
 */
export function canSeeStaffOnlyPages(
  role: string | null | undefined,
  demo: boolean = IS_DEMO
): boolean {
  return isPlatformStaff(role) || (demo && role === "group_admin");
}
