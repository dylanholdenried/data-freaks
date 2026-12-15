import { isPreOwnedDepartment } from "@/lib/buy-box/sale-books";
import { isFiDepartment } from "@/lib/dashboard/pace";
import { normalizeDepartmentName } from "@/lib/departments/name-rules";

export type LeaderboardDepartment = {
  id: string;
  name: string;
  store_id: string;
  is_active: boolean;
  rolls_up_to_department_id: string | null;
};

/** One leaderboard column for a New department (Fleet desks count with their parent). */
export type NewDeptColumn = { key: string; label: string };

/** Which column a department's units land in: Pre-Owned, a New column, or none (F&I). */
export type DeptColumn = { kind: "preowned" } | { kind: "new"; key: string; label: string } | null;

/**
 * Sorts each department into a leaderboard column. A department that rolls up to
 * another (Chevrolet Fleet → New Chevrolet) counts with its parent. New departments
 * with the same name in different stores share one column, so "All stores" shows
 * one "New CDJR" column, not one per store. F&I departments only count in the totals.
 */
export function departmentColumns(
  departments: LeaderboardDepartment[]
): Map<string, DeptColumn> {
  const byId = new Map(departments.map((d) => [d.id, d]));
  const out = new Map<string, DeptColumn>();
  for (const d of departments) {
    const card = (d.rolls_up_to_department_id && byId.get(d.rolls_up_to_department_id)) || d;
    if (isPreOwnedDepartment(card.name) || isPreOwnedDepartment(d.name)) {
      out.set(d.id, { kind: "preowned" });
    } else if (isFiDepartment(card.name) || isFiDepartment(d.name)) {
      out.set(d.id, null);
    } else {
      const label = normalizeDepartmentName(card.name);
      out.set(d.id, { kind: "new", key: label.toLowerCase(), label });
    }
  }
  return out;
}

/**
 * The New columns to show for the selected stores: every active New department there,
 * plus any other one that has units in the view (an inactive desk that still sold
 * this month). Sorted by name.
 */
export function newColumnsForStores(
  departments: LeaderboardDepartment[],
  columns: Map<string, DeptColumn>,
  storeIds: ReadonlySet<string>,
  keysWithUnits: ReadonlySet<string>
): NewDeptColumn[] {
  const shown = new Map<string, string>();
  for (const d of departments) {
    if (!storeIds.has(d.store_id)) continue;
    const col = columns.get(d.id);
    if (!col || col.kind !== "new") continue;
    if (!d.is_active && !keysWithUnits.has(col.key)) continue;
    if (!shown.has(col.key)) shown.set(col.key, col.label);
  }
  return Array.from(shown, ([key, label]) => ({ key, label })).sort((a, b) =>
    a.label.localeCompare(b.label)
  );
}
