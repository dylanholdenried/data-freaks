import { describe, expect, it } from "vitest";
import {
  ageConfirmError,
  ageNeedsConfirm,
  describeAgeYears,
  parseAgeDays,
} from "./age-check";

describe("deal age check", () => {
  it("reads whole numbers only", () => {
    expect(parseAgeDays(" 45 ")).toBe(45);
    expect(parseAgeDays("")).toBeNull();
    expect(parseAgeDays("4.5")).toBeNull();
    expect(parseAgeDays("-3")).toBeNull();
  });

  it("asks for confirmation only past 365 days", () => {
    expect(ageNeedsConfirm("0")).toBe(false);
    expect(ageNeedsConfirm("365")).toBe(false);
    expect(ageNeedsConfirm("366")).toBe(true);
    expect(ageNeedsConfirm("69601")).toBe(true);
    expect(ageNeedsConfirm("")).toBe(false);
  });

  it("says how long the age really is", () => {
    expect(describeAgeYears(548)).toBe("about 1.5 years");
    expect(describeAgeYears(69601)).toBe("about 191 years");
  });

  it("explains the problem only when one exists", () => {
    expect(ageConfirmError("120")).toBeNull();
    expect(ageConfirmError("5522")).toBe(
      'Age is 5,522 days (about 15 years). Check it, or tick "This age is correct" under the Age box.'
    );
  });
});
