import { describe, expect, it } from "vitest";
import { buildAdminActivityRow } from "./admin-activity";
import { describeActivity, sourceLabel, summarizeChanges, tableLabel } from "./admin-activity-format";

describe("describeActivity", () => {
  it("names single-row changes", () => {
    expect(describeActivity({ action: "update", table_name: "stores", row_count: 1 })).toBe(
      "Changed store"
    );
    expect(describeActivity({ action: "insert", table_name: "profiles", row_count: null })).toBe(
      "Added user"
    );
  });

  it("counts multi-row changes", () => {
    expect(describeActivity({ action: "delete", table_name: "deals", row_count: 1250 })).toBe(
      "Deleted 1,250 deal rows"
    );
  });

  it("labels app-written events and unknown values", () => {
    expect(describeActivity({ action: "view", table_name: null, row_count: null })).toBe(
      "Opened dealer data"
    );
    expect(describeActivity({ action: "some_new_thing", table_name: null, row_count: null })).toBe(
      "some new thing"
    );
    expect(tableLabel("brand_new_table")).toBe("brand new table");
    expect(sourceLabel("database")).toBe("Direct database");
  });
});

describe("summarizeChanges", () => {
  it("lists old → new for updates only", () => {
    expect(summarizeChanges("update", { name: ["A", "B"], status: [null, "active"] })).toBe(
      "name: A → B; status: (blank) → active"
    );
    expect(summarizeChanges("insert", { name: "A" })).toBe("");
  });

  it("caps the number of fields and long values", () => {
    const many = { a: [1, 2], b: [1, 2], c: [1, 2], d: [1, 2], e: [1, 2], f: [1, 2] };
    expect(summarizeChanges("update", many)).toBe("a: 1 → 2; b: 1 → 2; c: 1 → 2; d: 1 → 2; +2 more");
    expect(summarizeChanges("update", { notes: ["x".repeat(60), "y"] })).toBe(
      `notes: ${"x".repeat(37)}... → y`
    );
  });
});

describe("buildAdminActivityRow", () => {
  it("defaults to the admin panel and fills blanks", () => {
    expect(buildAdminActivityRow({ actorProfileId: "p1", action: "invite_sent" })).toEqual({
      source: "admin_panel",
      actor_profile_id: "p1",
      actor_is_staff: true,
      action: "invite_sent",
      table_name: null,
      record_id: null,
      dealer_group_id: null,
      store_id: null,
      changes: {},
      detail: null,
    });
  });
});
