import { describe, expect, it } from "vitest";
import { shortStoreName, storeShortNames } from "./store-names";

describe("storeShortNames", () => {
  it("drops the shared group prefix", () => {
    const m = storeShortNames([
      "Jim Butler Centralia",
      "Jim Butler Kia",
      "Jim Butler Maserati",
    ]);
    expect(m.get("Jim Butler Centralia")).toBe("Centralia");
    expect(m.get("Jim Butler Kia")).toBe("Kia");
    expect(m.get("Jim Butler Maserati")).toBe("Maserati");
  });

  it("keeps multi-word endings", () => {
    const m = storeShortNames(["Bommarito Audi West County", "Bommarito Mazda"]);
    expect(m.get("Bommarito Audi West County")).toBe("Audi West County");
    expect(m.get("Bommarito Mazda")).toBe("Mazda");
  });

  it("keeps a lone store's full name", () => {
    expect(storeShortNames(["Bommarito Audi"]).get("Bommarito Audi")).toBe(
      "Bommarito Audi"
    );
  });

  it("never shortens a name to nothing", () => {
    const m = storeShortNames(["Jim Butler", "Jim Butler Kia"]);
    expect(m.get("Jim Butler")).toBe("Butler");
    expect(m.get("Jim Butler Kia")).toBe("Butler Kia");
  });

  it("leaves unrelated names alone", () => {
    const m = storeShortNames(["Freak Chevrolet", "ACQ Kia"]);
    expect(m.get("Freak Chevrolet")).toBe("Freak Chevrolet");
  });

  it("ignores case in the prefix", () => {
    const m = storeShortNames(["JIM BUTLER Linn", "Jim Butler Fenton"]);
    expect(m.get("JIM BUTLER Linn")).toBe("Linn");
  });
});

describe("shortStoreName", () => {
  it("shortens against the other stores shown", () => {
    expect(
      shortStoreName("Jim Butler Linn", ["Jim Butler Linn", "Jim Butler Outlet"])
    ).toBe("Linn");
  });
});
