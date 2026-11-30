/** Minimum password length we ask for (Supabase Auth enforces its own rules too). */
export const MIN_PASSWORD_LENGTH = 8;

/** Plain-English rules shown on the set-password page before anyone types. */
export const PASSWORD_RULES_HINT =
  "Use at least 8 characters. Common or previously leaked passwords (like Password1! or a name plus a year) are blocked, so a short phrase of three or four unrelated words works best.";

type AuthErrorLike = {
  code?: string | null;
  message?: string | null;
  reasons?: readonly string[] | null;
};

/**
 * Turn a Supabase Auth password-update error into a message a dealer can act on.
 * Returns null for errors that aren't about the password itself (the caller keeps
 * its own generic handling for those).
 */
export function friendlyPasswordError(err: AuthErrorLike | null | undefined): string | null {
  if (!err) return null;
  const code = (err.code ?? "").toLowerCase();
  const message = (err.message ?? "").toLowerCase();
  const reasons = (err.reasons ?? []).map((r) => r.toLowerCase());

  if (code === "same_password" || message.includes("different from the old password")) {
    return "That's the same as your current password. Choose a new one.";
  }

  const isWeak =
    code === "weak_password" ||
    message.includes("weak") ||
    message.includes("easy to guess") ||
    message.includes("at least") ||
    message.includes("should contain");
  if (!isWeak) return null;

  if (reasons.includes("pwned") || message.includes("known to be weak") || message.includes("easy to guess")) {
    return "That password shows up in lists of leaked passwords, so it isn't allowed. Try a short phrase of three or four unrelated words. Your link is still good, so just enter a different password.";
  }
  // Check "characters" before "length": its message also contains "at least".
  if (reasons.includes("characters") || message.includes("should contain")) {
    return "That password needs a mix of characters (for example upper- and lower-case letters and a number). Your link is still good, so just enter a different password.";
  }
  if (reasons.includes("length") || message.includes("at least")) {
    return `That password is too short. Use at least ${MIN_PASSWORD_LENGTH} characters. Your link is still good, so just enter a different password.`;
  }
  return "That password is too easy to guess. Choose a longer, less common one. Your link is still good, so just enter a different password.";
}
