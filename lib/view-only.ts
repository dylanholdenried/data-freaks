import { cookies } from "next/headers";
import { canMutateAppData, isStoreViewer } from "@/lib/roles";

/**
 * View Only (store_viewer) helpers.
 *
 * "View as user" (impersonation) was removed on 2026-11-30 (Security Phase 2, Batch 1).
 * It swapped the owner into a real session as the target user. Permissions are now
 * verified by supabase/tests/permissions.sql instead.
 */

/** Cookie the removed impersonation feature used. Only ever cleared now. */
const LEGACY_IMPERSONATION_COOKIE = "df_impersonation";

/** True when write UI should be hidden / mutations blocked for this role. */
export async function isAppViewOnly(role: string | null | undefined): Promise<boolean> {
  return isStoreViewer(role);
}

/** Shared mutate gate: View Only users cannot create, update or delete app data. */
export async function assertCanMutateAppData(role: string | null | undefined): Promise<void> {
  if (!canMutateAppData(role)) {
    throw new Error("View only access — changes are not allowed");
  }
}

/** Remove the leftover impersonation cookie, if a browser still has one (called on sign-out). */
export async function clearLegacyImpersonationCookie(): Promise<void> {
  const cookieStore = cookies();
  if (!cookieStore.get(LEGACY_IMPERSONATION_COOKIE)) return;
  cookieStore.set({
    name: LEGACY_IMPERSONATION_COOKIE,
    value: "",
    path: "/",
    maxAge: 0,
  });
}
