import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

/**
 * Admin activity log (DPA Section 3 item 5): app-written entries.
 *
 * Changes to the database are logged by database triggers (see the
 * 20261218041950_admin_activity_log migration). This file covers what triggers can't see:
 * staff opening a dealer group's data, and actions that only touch Supabase Auth or send
 * email (password resets, invites, confirmation emails).
 *
 * Logging must never break the page or action it describes: every function here swallows
 * its own errors (and reports them to the server log).
 */

export type AdminActivityEvent = {
  actorProfileId: string;
  action: string;
  dealerGroupId?: string | null;
  storeId?: string | null;
  tableName?: string | null;
  recordId?: string | null;
  detail?: string | null;
  changes?: Record<string, unknown>;
  /** Where it happened: the admin panel (default) or the dealer app. */
  source?: "admin_panel" | "app";
};

/** Views of the same group by the same staff member within this window count once. */
export const VIEW_DEDUPE_MINUTES = 30;

export function buildAdminActivityRow(event: AdminActivityEvent) {
  return {
    source: event.source ?? "admin_panel",
    actor_profile_id: event.actorProfileId,
    actor_is_staff: true,
    action: event.action,
    table_name: event.tableName ?? null,
    record_id: event.recordId ?? null,
    dealer_group_id: event.dealerGroupId ?? null,
    store_id: event.storeId ?? null,
    changes: event.changes ?? {},
    detail: event.detail ?? null,
  };
}

/** Record an admin action that doesn't change a logged table (emails, Auth-only changes). */
export async function logAdminEvent(
  event: AdminActivityEvent,
  client?: SupabaseClient
): Promise<void> {
  try {
    const service = client ?? createSupabaseServiceClient({ actorProfileId: event.actorProfileId });
    const { error } = await service.from("admin_activity_log").insert(buildAdminActivityRow(event));
    if (error) console.error("admin_activity_log insert failed", error.message);
  } catch (e) {
    console.error("admin_activity_log insert failed", e);
  }
}

/**
 * Record that a staff member opened a dealer group's data (in the app or an admin screen).
 * Repeat views of the same group within VIEW_DEDUPE_MINUTES are not logged again.
 */
export async function logStaffView(event: {
  actorProfileId: string;
  dealerGroupId: string | null | undefined;
  where: string;
  source?: "admin_panel" | "app";
  recordId?: string | null;
}): Promise<void> {
  if (!event.dealerGroupId) return;
  try {
    const service = createSupabaseServiceClient({ actorProfileId: event.actorProfileId });
    const since = new Date(Date.now() - VIEW_DEDUPE_MINUTES * 60_000).toISOString();
    const { data: recent, error: readError } = await service
      .from("admin_activity_log")
      .select("id")
      .eq("action", "view")
      .eq("actor_profile_id", event.actorProfileId)
      .eq("dealer_group_id", event.dealerGroupId)
      .gte("occurred_at", since)
      .limit(1);
    if (readError) {
      console.error("admin_activity_log view check failed", readError.message);
      return;
    }
    if (recent && recent.length > 0) return;

    await logAdminEvent(
      {
        actorProfileId: event.actorProfileId,
        action: "view",
        dealerGroupId: event.dealerGroupId,
        recordId: event.recordId ?? null,
        detail: event.where,
        source: event.source,
      },
      service
    );
  } catch (e) {
    console.error("admin_activity_log view failed", e);
  }
}
