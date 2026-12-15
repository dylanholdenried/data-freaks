import { describe, expect, it } from "vitest";
import {
  departmentColumns,
  newColumnsForStores,
  type LeaderboardDepartment,
} from "./columns";

function dept(
  id: string,
  name: string,
  store_id: string,
  extra: Partial<LeaderboardDepartment> = {}
): LeaderboardDepartment {
  return { id, name, store_id, is_active: true, rolls_up_to_department_id: null, ...extra };
}

const departments: LeaderboardDepartment[] = [
  dept("linn-chevy", "New Chevrolet", "linn"),
  dept("linn-chevy-fleet", "Chevrolet Fleet", "linn", { rolls_up_to_department_id: "linn-chevy" }),
  dept("linn-cdjr", "New CDJR", "linn"),
  dept("linn-po", "Pre-Owned", "linn"),
  dept("cen-chevy", "New  Chevrolet", "centralia"),
  dept("cen-po", "Pre-Owned", "centralia"),
  dept("kia-new", "New Kia", "kia"),
  dept("kia-fi", "F&I", "kia"),
  dept("kia-old", "New Kia Old Desk", "kia", { is_active: false }),
];

describe("leaderboard columns", () => {
  const cols = departmentColumns(departments);

  it("puts fleet desks with their parent and Pre-Owned in its own column", () => {
    expect(cols.get("linn-chevy-fleet")).toEqual({ kind: "new", key: "new chevrolet", label: "New Chevrolet" });
    expect(cols.get("linn-po")).toEqual({ kind: "preowned" });
    expect(cols.get("kia-fi")).toBeNull();
  });

  it("shares one column across stores for the same department name", () => {
    expect(cols.get("cen-chevy")).toEqual(cols.get("linn-chevy"));
  });

  it("shows only the selected stores' active New departments, sorted by name", () => {
    expect(newColumnsForStores(departments, cols, new Set(["linn", "centralia", "kia"]), new Set())).toEqual([
      { key: "new cdjr", label: "New CDJR" },
      { key: "new chevrolet", label: "New Chevrolet" },
      { key: "new kia", label: "New Kia" },
    ]);
    expect(newColumnsForStores(departments, cols, new Set(["kia"]), new Set()).map((c) => c.label)).toEqual([
      "New Kia",
    ]);
  });

  it("keeps an inactive desk's column while it still has units in the view", () => {
    const shown = newColumnsForStores(departments, cols, new Set(["kia"]), new Set(["new kia old desk"]));
    expect(shown.map((c) => c.label)).toEqual(["New Kia", "New Kia Old Desk"]);
  });
});
