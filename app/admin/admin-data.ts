import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { profileMatchAuthUserId } from "@/lib/supabase/profile-match";
import { isOwnerAdmin, isPlatformStaff } from "@/lib/roles";
import { redirectOwnerAdminIfMfaRequired } from "@/lib/mfa";
import type { SupabaseClient } from "@supabase/supabase-js";

export type AdminContext = {
  supabase: SupabaseClient;
  profileId: string;
  role: string;
  isOwner: boolean;
};

/** Confirm the current session is an active platform staff admin, then return a service client for admin reads/writes. */
export async function requireAdminServiceClient(): Promise<SupabaseClient> {
  const { supabase } = await requireAdminContext();
  return supabase;
}

/**
 * Same gate as requireAdminServiceClient, plus the admin's profile id (for audit fields).
 * Uses getUser() (validated JWT) + service-role profile read so RLS cannot false-negative
 * platform admins out of /admin after a mutation.
 */
export async function requireAdminContext(): Promise<AdminContext> {
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    redirect("/login");
  }

  const service = createSupabaseServiceClient();
  const { data: profile } = await service
    .from("profiles")
    .select("id, role, status")
    .or(profileMatchAuthUserId(user.id))
    .maybeSingle();

  if (!profile || profile.status !== "active" || !isPlatformStaff(profile.role)) {
    redirect("/app");
  }

  await redirectOwnerAdminIfMfaRequired(supabase, profile.role);

  return {
    // Every write through this client is recorded in the admin activity log under this
    // staff member's name (the database reads the actor header).
    supabase: createSupabaseServiceClient({ actorProfileId: profile.id }),
    profileId: profile.id,
    role: profile.role,
    isOwner: isOwnerAdmin(profile.role),
  };
}
