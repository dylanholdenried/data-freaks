function siteBase() {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}

/**
 * The emailed sign-in URL. It points at our /sign-in-link page, which redeems the
 * one-time token only when the person clicks "Sign in" (a POST), never on page load,
 * so email scanners that open links automatically can't burn it.
 */
export function buildSignInLink(hashedToken: string): string {
  const params = new URLSearchParams({ token_hash: hashedToken });
  return `${siteBase()}/sign-in-link?${params.toString()}`;
}
