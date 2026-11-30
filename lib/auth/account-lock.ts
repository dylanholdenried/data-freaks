import type { SupabaseClient } from "@supabase/supabase-js";

/** ~100 years. Supabase Auth has no "forever" ban; this is the documented pattern. */
const BAN_FOREVER = "876000h";

/**
 * Keep the Supabase Auth login lock in step with profiles.status.
 *
 * - status "disabled" → ban the auth user. They can't sign in, and their refresh
 *   token stops working, so any open session ends within the access-token lifetime
 *   (≤ 1 hour). Data access ends immediately regardless, because RLS requires an
 *   active profile.
 * - any other status → lift the ban (no-op if they were never banned).
 *
 * Requires the service-role client. Returns an error message instead of throwing so
 * callers can decide whether to fail or warn.
 */
export async function syncAuthLoginLock(
  service: SupabaseClient,
  authUserId: string | null | undefined,
  status: string | null | undefined
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!authUserId) return { ok: true };
  const { error } = await service.auth.admin.updateUserById(authUserId, {
    ban_duration: status === "disabled" ? BAN_FOREVER : "none",
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
