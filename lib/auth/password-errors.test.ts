import { describe, expect, it } from "vitest";
import { friendlyPasswordError } from "./password-errors";

describe("friendlyPasswordError", () => {
  it("explains a leaked/common password (the Kinsey case) and says the link still works", () => {
    const msg = friendlyPasswordError({
      code: "weak_password",
      message: "Password is known to be weak and easy to guess, please choose a different one.",
      reasons: ["pwned"],
    });
    expect(msg).toMatch(/leaked passwords/);
    expect(msg).toMatch(/link is still good/);
  });

  it("recognises the leaked-password message even without a code", () => {
    const msg = friendlyPasswordError({
      message: "Password is known to be weak and easy to guess, please choose a different one.",
    });
    expect(msg).toMatch(/leaked passwords/);
  });

  it("explains a too-short password", () => {
    const msg = friendlyPasswordError({
      code: "weak_password",
      message: "Password should be at least 8 characters.",
      reasons: ["length"],
    });
    expect(msg).toMatch(/too short/);
  });

  it("explains a missing character mix", () => {
    const msg = friendlyPasswordError({
      code: "weak_password",
      message: "Password should contain at least one character of each: abc..., ABC..., 0123...",
      reasons: ["characters"],
    });
    expect(msg).toMatch(/mix of characters/);
  });

  it("explains reusing the same password", () => {
    expect(
      friendlyPasswordError({
        code: "same_password",
        message: "New password should be different from the old password.",
      })
    ).toMatch(/same as your current password/);
  });

  it("returns null for errors that aren't about the password", () => {
    expect(friendlyPasswordError({ code: "session_not_found", message: "Session not found" })).toBeNull();
    expect(friendlyPasswordError(null)).toBeNull();
  });
});
