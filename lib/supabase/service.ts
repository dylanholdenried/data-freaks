import { createClient } from "@supabase/supabase-js";

/** Request header that names the signed-in staff member behind an admin-panel change. */
export const ADMIN_ACTOR_HEADER = "x-dealeracq-actor";

/**
 * Service-role client (bypasses RLS). Server-only.
 *
 * Pass `actorProfileId` (the signed-in platform staff member's profile id) whenever the
 * client is used on that person's behalf: the database records it in the admin activity
 * log as who made each change. Without it, changes are logged as "system".
 */
export function createSupabaseServiceClient(options?: { actorProfileId?: string | null }) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for service client"
    );
  }

  const actor = options?.actorProfileId?.trim();

  return createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    ...(actor ? { global: { headers: { [ADMIN_ACTOR_HEADER]: actor } } } : {}),
  });
}
