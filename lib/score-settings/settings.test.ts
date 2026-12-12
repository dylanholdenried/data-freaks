import { describe, expect, it } from "vitest";
import type { BuyBoxSettings } from "@/lib/profit-center/buyBox";
import {
  groupDefaultForStore,
  settingsForStores,
  toBuyBoxSettings,
  validateStoreSettings,
  type ScoreSettingsBundle,
  type StoreScoreSettings,
} from "./settings";

const GROUP: BuyBoxSettings = {
  minVolume: 4,
  weightFront: 0.25,
  weightBack: 0.5,
  weightTurn: 0.25,
  weightTrade: 0,
  listSize: 10,
};
const OWN: StoreScoreSettings = {
  weightFront: 20,
  weightBack: 20,
  weightTurn: 55,
  weightTrade: 5,
  minVolume: 6,
  scoreLine: 65,
  daysSupply: 60,
};
const BUNDLE: ScoreSettingsBundle = { group: GROUP, byStore: { linn: OWN } };

describe("score settings", () => {
  it("leaves a store on the group default until it saves its own", () => {
    expect(settingsForStores(BUNDLE, ["centralia"])).toBe(GROUP);
    expect(groupDefaultForStore(GROUP)).toEqual({
      weightFront: 25,
      weightBack: 50,
      weightTurn: 25,
      weightTrade: 0,
      minVolume: 4,
      scoreLine: 70,
      daysSupply: 45,
    });
  });

  it("turning the group default into sliders and back changes nothing", () => {
    expect(toBuyBoxSettings(groupDefaultForStore(GROUP), GROUP)).toEqual(GROUP);
  });

  it("uses a store's own settings only when it is the one store shown", () => {
    const own = settingsForStores(BUNDLE, ["linn"]);
    expect(own.weightTurn).toBeCloseTo(0.55);
    expect(own.minVolume).toBe(6);
    expect(own.listSize).toBe(10);
    expect(settingsForStores(BUNDLE, "all")).toBe(GROUP);
    expect(settingsForStores(BUNDLE, ["linn", "centralia"])).toBe(GROUP);
  });

  it("rejects values the database would refuse", () => {
    expect(validateStoreSettings(OWN)).toBeNull();
    expect(validateStoreSettings({ ...OWN, weightTurn: 101 })).toMatch(/weight/);
    expect(validateStoreSettings({ ...OWN, weightTurn: NaN })).toMatch(/weight/);
    expect(
      validateStoreSettings({
        ...OWN,
        weightFront: 0,
        weightBack: 0,
        weightTurn: 0,
        weightTrade: 0,
      })
    ).toMatch(/above zero/);
    expect(validateStoreSettings({ ...OWN, scoreLine: 20 })).toMatch(/Score line/);
    expect(validateStoreSettings({ ...OWN, daysSupply: 45.5 })).toMatch(/Days/);
    expect(validateStoreSettings({ ...OWN, minVolume: 0 })).toMatch(/Sales/);
  });
});
