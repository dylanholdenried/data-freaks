/**
 * Plain-English labels for the admin activity log page (/admin/activity). Pure functions,
 * no database access, so they can be unit tested.
 */

export type ActivitySource = "admin_panel" | "app" | "system" | "auth" | "database";

export const SOURCE_LABELS: Record<ActivitySource, string> = {
  admin_panel: "Admin panel",
  app: "DealerACQ app",
  system: "Automatic (server)",
  auth: "Sign-in system",
  database: "Direct database",
};

const ACTION_LABELS: Record<string, string> = {
  insert: "Added",
  update: "Changed",
  delete: "Deleted",
  view: "Opened dealer data",
  password_reset_sent: "Sent password reset",
  invite_sent: "Sent invite",
  confirmation_email_sent: "Resent sign-up confirmation",
};

const TABLE_LABELS: Record<string, string> = {
  dealer_groups: "auto group",
  stores: "store",
  profiles: "user",
  user_store_access: "store access",
  dealer_group_requests: "sign-up request",
  deals: "deal",
  trades: "trade",
  deal_import_batches: "bulk upload",
  deal_salespeople: "deal salesperson",
  deal_notes: "deal note",
  deal_flags: "deal flag",
  inv_units: "inventory unit",
  inv_snapshots: "inventory snapshot",
  inv_movements: "inventory movement",
  inv_price_actions: "price change",
  inv_daily_metrics: "inventory metrics",
  inv_write_down_list: "write-down list",
  inv_acq_tags: "Acquire tag",
  acq_purchases: "Acquire purchase",
  acq_purchase_reported: "Acquire reported purchase",
  acq_buyers: "Acquire buyer",
  acquisition_sources: "acquisition source",
  acquisition_source_departments: "acquisition source setting",
  departments: "department",
  department_goals: "department goal",
  department_makes: "department make",
  salespeople: "salesperson",
  finance_managers: "finance manager",
  profit_center_settings: "profit center settings",
  price_bands: "price band",
  store_calendar_days: "store calendar",
  store_inventory_settings: "inventory settings",
  store_score_settings: "score settings",
  vehicle_makes: "vehicle make",
  vehicle_models: "vehicle model",
};

export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source as ActivitySource] ?? source;
}

export function tableLabel(table: string | null | undefined): string {
  if (!table) return "";
  return TABLE_LABELS[table] ?? table.replace(/_/g, " ");
}

/** One-line summary, e.g. "Changed store", "Added 3 salesperson rows", "Opened dealer data". */
export function describeActivity(entry: {
  action: string;
  table_name: string | null;
  row_count: number | null;
}): string {
  const verb = ACTION_LABELS[entry.action] ?? entry.action.replace(/_/g, " ");
  if (!["insert", "update", "delete"].includes(entry.action)) return verb;
  const what = tableLabel(entry.table_name) || "record";
  const count = entry.row_count ?? 1;
  return count > 1 ? `${verb} ${count.toLocaleString("en-US")} ${what} rows` : `${verb} ${what}`;
}

/** Short text for the "changes" column of an update: "name: A → B; status: x → y". */
export function summarizeChanges(
  action: string,
  changes: Record<string, unknown> | null | undefined,
  maxFields = 4
): string {
  if (!changes || action !== "update") return "";
  const parts: string[] = [];
  for (const [field, value] of Object.entries(changes)) {
    if (!Array.isArray(value) || value.length !== 2) continue;
    parts.push(`${field}: ${short(value[0])} → ${short(value[1])}`);
  }
  if (parts.length <= maxFields) return parts.join("; ");
  return `${parts.slice(0, maxFields).join("; ")}; +${parts.length - maxFields} more`;
}

function short(value: unknown): string {
  if (value === null || value === undefined || value === "") return "(blank)";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.length > 40 ? `${text.slice(0, 37)}...` : text;
}
