/**
 * Without an emailed token in the same request, a password change needs a sign-in
 * within this window. Covers "my first password was rejected, let me try another".
 */
export const FRESH_SIGN_IN_MS = 10 * 60_000;

export function isFreshSignIn(
  lastSignInAt: string | null | undefined,
  now: number = Date.now()
): boolean {
  const lastSignIn = lastSignInAt ? Date.parse(lastSignInAt) : NaN;
  if (!Number.isFinite(lastSignIn)) return false;
  const age = now - lastSignIn;
  // Allow a little clock skew between Supabase and our server, but nothing in the future beyond that.
  return age >= -60_000 && age <= FRESH_SIGN_IN_MS;
}
