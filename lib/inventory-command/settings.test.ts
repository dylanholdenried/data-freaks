import { describe, expect, it } from "vitest";
import { autoSourceForStock, isPurchaseStock, resolveAcqSource } from "./acq-source";
import { dhUnitsForStore } from "./dh-purchases";
import { countTtlFails } from "./compute";
import { buildToShort } from "./midmo";
import {
  DEFAULT_INV_SETTINGS,
  parseStockPrefixes,
  settingsFromRow,
  validateInvSettings,
  type InvSettings,
  type PurchaseRule,
} from "./settings";
import type { InvUnitRow } from "./types";

const jimButler: PurchaseRule = { sourceName: "Dylan Purchase", stockPrefixes: ["DHL", "DHC"] };
const none: PurchaseRule = DEFAULT_INV_SETTINGS.purchase;

describe("purchase stock rule", () => {
  it("tags prefix + digits as the store's purchase source", () => {
    expect(autoSourceForStock("dhl1042", jimButler).source).toBe("Dylan Purchase");
    expect(autoSourceForStock("DHC1000", jimButler).source).toBe("Dylan Purchase");
    expect(autoSourceForStock("LH1042", { sourceName: "DealerACQ Purchase", stockPrefixes: ["LH"] }).source).toBe(
      "DealerACQ Purchase"
    );
  });

  it("treats a trade taken on a purchase as a used car trade", () => {
    expect(autoSourceForStock("DHL1087A", jimButler).source).toBe("Used Car Trade");
  });

  it("does nothing for a store without prefixes", () => {
    expect(autoSourceForStock("DHL1042", none)).toEqual({ source: null, note: null });
  });

  it("keeps the other stock rules", () => {
    expect(autoSourceForStock("123456A", none).source).toBe("New Car Trade");
    expect(autoSourceForStock("C123456B", none).source).toBe("Used Car Trade");
    expect(autoSourceForStock("1234", none).note).toMatch(/manual/);
  });

  it("only uses the rule's source when the store has that source", () => {
    const manual = new Map<string, string>();
    expect(resolveAcqSource("DHL1042", manual, ["Dylan Purchase"], jimButler).source).toBe(
      "Dylan Purchase"
    );
    expect(resolveAcqSource("DHL1042", manual, ["Used Car Trade"], jimButler).source).toBeNull();
  });

  it("matches a prefix as text, not a pattern", () => {
    expect(isPurchaseStock("D1042", ["D.H"])).toBe(false);
    expect(isPurchaseStock("D.H1042", ["D.H"])).toBe(true);
  });

  it("lists the store's purchases on the purchases tab", () => {
    const units = ["DHL1000", "DHC1001", "DHL1000A", "123456A"].map(
      (stk) => ({ stk }) as InvUnitRow
    );
    expect(dhUnitsForStore(units, ["DHL", "DHC"]).map((u) => u.stk)).toEqual(["DHL1000", "DHC1001"]);
    expect(dhUnitsForStore(units, [])).toEqual([]);
  });
});

describe("inventory targets", () => {
  it("defaults to today's numbers", () => {
    expect(settingsFromRow(null)).toEqual(DEFAULT_INV_SETTINGS);
    expect(DEFAULT_INV_SETTINGS.targets).toEqual({
      stock: 225,
      turnDays: 45,
      ttlDays: 5,
      fullPhotoCount: 16,
      staleDays: 7,
    });
    expect(buildToShort(200)).toBe("build to 225 · 25 short");
  });

  it("grades against the store's own targets", () => {
    const units = [
      { age: 4, ph: 0 },
      { age: 8, ph: 10 },
      { age: 30, ph: 20 },
    ];
    expect(countTtlFails(units)).toBe(1);
    expect(countTtlFails(units, { ...DEFAULT_INV_SETTINGS.targets, ttlDays: 3, fullPhotoCount: 25 })).toBe(3);
    expect(buildToShort(150, 140)).toBe("build to 140 · 10 over");
  });

  it("checks the numbers and the prefixes", () => {
    const ok: InvSettings = {
      targets: { stock: 140, turnDays: 45, ttlDays: 5, fullPhotoCount: 16, staleDays: 7 },
      purchase: { sourceName: "DealerACQ Purchase", stockPrefixes: ["LF"] },
    };
    expect(validateInvSettings(ok)).toBeNull();
    expect(validateInvSettings({ ...ok, targets: { ...ok.targets, stock: 0 } })).toMatch(/Stock target/);
    expect(validateInvSettings({ ...ok, targets: { ...ok.targets, turnDays: 45.5 } })).toMatch(/whole number/);
    expect(validateInvSettings({ ...ok, purchase: { ...ok.purchase, sourceName: "  " } })).toMatch(/source name/);
    expect(validateInvSettings({ ...ok, purchase: { ...ok.purchase, stockPrefixes: ["1AB"] } })).toMatch(/1AB/);
  });

  it("reads prefixes typed with commas or spaces", () => {
    expect(parseStockPrefixes(" dhl, DHC  dhl ")).toEqual(["DHL", "DHC"]);
    expect(parseStockPrefixes("")).toEqual([]);
  });
});
