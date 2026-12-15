import { describe, expect, it } from "vitest";
import { canSeeStaffOnlyPages, demoPointsAtProduction } from "./demo";

describe("demo mode", () => {
  it("refuses to run the demo against the production database", () => {
    expect(demoPointsAtProduction("https://wcovtrhaynfvufwdcyjm.supabase.co", true)).toBe(true);
    expect(demoPointsAtProduction("https://bvqlsibpmvaqrwmjslfe.supabase.co", true)).toBe(false);
    // The live site (demo mode off) is never blocked.
    expect(demoPointsAtProduction("https://wcovtrhaynfvufwdcyjm.supabase.co", false)).toBe(false);
  });

  it("opens staff-only pages to group admins in the demo only", () => {
    expect(canSeeStaffOnlyPages("group_admin", true)).toBe(true);
    expect(canSeeStaffOnlyPages("group_admin", false)).toBe(false);
    expect(canSeeStaffOnlyPages("store_admin", true)).toBe(false);
    expect(canSeeStaffOnlyPages("store_viewer", true)).toBe(false);
    expect(canSeeStaffOnlyPages("platform_admin", false)).toBe(true);
    expect(canSeeStaffOnlyPages("owner_admin", false)).toBe(true);
  });
});
