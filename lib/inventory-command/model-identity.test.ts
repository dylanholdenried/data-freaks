import { describe, expect, it } from "vitest";
import {
  inventoryMatchesModel,
  inventoryModelIdentity,
  makeMatchKey,
  modelTokens,
} from "./model-identity";
import { parseVehMakeModel } from "./midmo";
import { filterModelInventoryUnits } from "@/lib/profit-center/inventoryBridge";
import type { InvUnitRow } from "./types";

const m = (veh: string, make: string, model: string) =>
  inventoryMatchesModel(inventoryModelIdentity(veh), make, model);

describe("inventoryMatchesModel", () => {
  it("keeps Blazer and TrailBlazer apart", () => {
    expect(m("2025 Chevrolet Blazer LT", "Chevrolet", "TrailBlazer")).toBe(false);
    expect(m("2025 Chevrolet Blazer RS", "Chevrolet", "Trailblazer")).toBe(false);
    expect(m("2025 Chevrolet TrailBlazer ACTIV", "Chevrolet", "TrailBlazer")).toBe(true);
    expect(m("2025 Chevrolet TrailBlazer LT", "CHEVROLET", "TRAILBLAZER")).toBe(true);
    expect(m("2025 Chevrolet TrailBlazer LT", "Chevrolet", "Blazer")).toBe(false);
    expect(m("2025 Chevrolet Blazer LT", "Chevrolet", "Blazer")).toBe(true);
    expect(m("2025 Chevrolet Blazer EV RS", "Chevrolet", "Blazer")).toBe(false);
    expect(m("2025 Chevrolet Blazer EV RS", "Chevrolet", "Blazer EV")).toBe(true);
  });

  it("keeps sibling models apart", () => {
    const pairs: [string, string, string][] = [
      ["2024 Jeep Grand Cherokee L Limited", "Jeep", "Grand Cherokee"],
      ["2024 Jeep Grand Cherokee Limited", "Jeep", "Cherokee"],
      ["2024 Jeep Cherokee Latitude", "Jeep", "Grand Cherokee"],
      ["2022 Dodge Grand Caravan SXT", "Dodge", "Grand Cherokee"],
      ["2024 Hyundai Santa Cruz NIGHT", "Hyundai", "Santa Fe"],
      ["2024 Hyundai Santa Fe SEL", "Hyundai", "Santa Cruz"],
      ["2023 Ford Bronco Sport Big Bend", "Ford", "Bronco"],
      ["2023 Ford Bronco Base", "Ford", "Bronco Sport"],
      ["2023 Ford Expedition Max XLT", "Ford", "Expedition"],
      ["2023 GMC Yukon XL SLT", "GMC", "Yukon"],
      ["2023 Mitsubishi Eclipse Cross Ralliart", "Mitsubishi", "Eclipse"],
      ["2023 Mitsubishi Outlander Sport 2.0 SE", "Mitsubishi", "Outlander"],
      ["2023 Buick Encore GX Essence", "Buick", "Encore"],
      ["2023 Mazda CX-50 Premium", "Mazda", "CX-5"],
      ["2023 Mazda CX-5 Grand Touring", "Mazda", "CX-50"],
      ["2023 Mazda CX-30 2.5 S", "Mazda", "CX-3"],
      ["2023 Toyota Corolla Cross LE", "Toyota", "Corolla"],
      ["2023 Toyota Grand Highlander XLE", "Toyota", "Highlander"],
      ["2023 Volkswagen Atlas Cross Sport SE", "Volkswagen", "Atlas"],
      ["2023 Jeep Wrangler Unlimited Sahara", "Jeep", "Wrangler"],
      ["2023 Jeep Wrangler Sport", "Jeep", "Wrangler Unlimited"],
      ["2024 Kia Niro EV Wave", "Kia", "Niro"],
      ["2024 Kia Niro LX", "Kia", "Niro EV"],
      ["2023 Ford F-250SD Lariat", "Ford", "F-150"],
      ["2023 Ford Transit Connect XLT", "Ford", "Transit 350"],
      ["2023 Genesis GV70 3.5T Sport", "Genesis", "G70"],
      ["2023 Land Rover Range Rover Sport SE", "Land Rover", "Range Rover"],
      ["2020 MINI Cooper S Countryman S", "MINI", "Cooper"],
      ["2023 Chevrolet Silverado 2500HD LT", "Chevrolet", "Silverado 1500"],
      ["2023 Lexus GX 550 Premium", "Lexus", "GX 460"],
      ["2023 Chevrolet Trax LT", "Chevrolet", "Traverse"],
    ];
    for (const [veh, make, model] of pairs) {
      expect([veh, model, m(veh, make, model)]).toEqual([veh, model, false]);
    }
  });

  it("still matches the same model written differently", () => {
    const pairs: [string, string, string][] = [
      ["2024 Jeep Grand Cherokee L Limited", "Jeep", "Grand Cherokee L"],
      ["2024 Jeep Grand Cherokee Limited", "Jeep", "GRAND CHEROKEE"],
      ["2023 Ford Bronco Sport Big Bend", "Ford", "Bronco Sport"],
      ["2023 Chevrolet Silverado 2500HD LT", "Chevrolet", "Silverado 2500"],
      ["2023 GMC Sierra 3500HD Denali", "GMC", "Sierra 3500"],
      ["2023 Ford F-250SD Lariat", "Ford", "F-250"],
      ["2023 Ford Transit-350 XLT", "Ford", "Transit 350"],
      ["2023 Lexus RX 350 Premium Plus", "Lexus", "RX"],
      ["2023 Lexus RX 350 Premium Plus", "Lexus", "RX 350"],
      ["2023 Lexus ES 300h F SPORT", "Lexus", "ES"],
      ["2023 Ram 4500HD SLT", "Ram", "4500"],
      ["2023 Chevrolet Express 2500 Work Van Cargo", "Chevrolet", "Express 2500"],
      ["2023 Buick Envision Avenir", "Buick", "Envision"],
      ["2023 Jeep Wagoneer Series II", "Jeep", "Wagoneer Series"],
      ["2023 Jeep Wagoneer Series II", "Jeep", "Wagoneer"],
      ["2023 Mazda CX-5 Grand Touring", "Mazda", "CX-5"],
      ["2023 Honda CR-V EX-L", "Honda", "CR-V"],
      ["2023 Chrysler Town & Country Touring-L", "Chrysler", "Town & Country"],
      ["2020 MINI Cooper S Countryman S", "MINI", "Countryman"],
      ["2020 MINI Cooper S Base", "MINI", "Cooper"],
      ["2023 BMW 5 Series 540i xDrive", "BMW", "540i"],
      ["2023 BMW 5 Series 540i xDrive", "BMW", "5 Series"],
      ["2023 Toyota Land Cruiser Base", "Toyota", "Land Cruiser"],
      ["2024 Kia Niro EV Wave", "Kia", "Niro EV"],
      ["2023 Jeep Wrangler Unlimited Sahara", "Jeep", "Wrangler Unlimited"],
      ["2023 Chevrolet Silverado 1500 LTD Custom", "Chevy", "Silverado 1500"],
      ["2023 Mercedes-Benz GLE 350 4MATIC", "Mercedes-Benz", "GLE-Class"],
    ];
    for (const [veh, make, model] of pairs) {
      expect([veh, model, m(veh, make, model)]).toEqual([veh, model, true]);
    }
  });

  it("never matches across makes", () => {
    expect(m("2023 Chevrolet Tahoe LT", "GMC", "Tahoe")).toBe(false);
    expect(m("2023 Ram 2500 Big Horn", "Dodge", "2500")).toBe(false);
  });
});

describe("helpers", () => {
  it("normalizes makes and model words", () => {
    expect(makeMatchKey("Mercedes Benz")).toBe(makeMatchKey("Mercedes-Benz"));
    expect(makeMatchKey("Chevy")).toBe("chevrolet");
    expect(modelTokens("Silverado 2500HD")).toEqual(["silverado", "2500"]);
    expect(modelTokens("F-250SD")).toEqual(["f", "250"]);
    expect(modelTokens("GLE-Class")).toEqual(["gle"]);
  });

  it("names the full model for the Mix tab", () => {
    expect(parseVehMakeModel("2024 Hyundai Santa Fe SEL")).toEqual({ make: "Hyundai", model: "Santa Fe" });
    expect(parseVehMakeModel("2024 Hyundai Santa Cruz NIGHT").model).toBe("Santa Cruz");
    expect(parseVehMakeModel("2024 Jeep Grand Cherokee L Laredo").model).toBe("Grand Cherokee L");
    expect(parseVehMakeModel("2023 Ford Expedition Max XLT").model).toBe("Expedition Max");
    expect(parseVehMakeModel("2023 Chevrolet Silverado 1500 LT").model).toBe("Silverado 1500");
    expect(parseVehMakeModel("2025 Chevrolet TrailBlazer ACTIV").model).toBe("TrailBlazer");
    expect(parseVehMakeModel("")).toEqual({ make: "Unknown", model: "" });
  });
});

describe("filterModelInventoryUnits", () => {
  const unit = (stk: string, veh: string) => ({ stk, veh }) as InvUnitRow;
  const lot = [
    unit("3987", "2025 Chevrolet Blazer LT"),
    unit("DHL1056", "2025 Chevrolet Blazer RS"),
    unit("156149A", "2025 Chevrolet TrailBlazer ACTIV"),
    unit("T2", "2024 Chevrolet TrailBlazer LT"),
  ];

  it("returns only TrailBlazers for the TrailBlazer cohort", () => {
    expect(filterModelInventoryUnits(lot, "Chevrolet", "TrailBlazer").map((u) => u.stk)).toEqual([
      "156149A",
      "T2",
    ]);
  });

  it("returns only Blazers for the Blazer cohort", () => {
    expect(filterModelInventoryUnits(lot, "Chevrolet", "Blazer").map((u) => u.stk)).toEqual([
      "3987",
      "DHL1056",
    ]);
  });
});
