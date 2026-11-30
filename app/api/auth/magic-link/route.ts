import { NextResponse } from "next/server";
import { z } from "zod";
import { clientIpFromRequest, rateLimit, tooManyResponseInit } from "@/lib/rate-limit";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { sendSignInLinkEmail } from "@/lib/email/resend";
import { buildSignInLink } from "@/lib/auth/sign-in-link";

const schema = z.object({
  email: z.string().email()
});

/**
 * Email a one-click sign-in link to an existing account.
 *
 * We build the link ourselves (admin.generateLink + our own email) instead of using
 * Supabase's built-in magic-link email: that one points straight at Supabase's
 * GET /verify, so corporate email scanners (Microsoft Safe Links, Proofpoint...) that
 * open every link burn the one-time token before the person clicks. Ours lands on
 * /sign-in-link, which only redeems the token when the person presses the button.
 */
export async function POST(req: Request) {
  try {
    const ip = clientIpFromRequest(req);
    const limited = await rateLimit(`auth:magic:ip:${ip}`, 5, 60_000);
    if (!limited.ok) {
      return NextResponse.json(
        { error: "Too many sign-in link requests. Please wait a minute and try again." },
        tooManyResponseInit(limited.retryAfterSec)
      );
    }

    const body = await req.json();
    const parsed = schema.parse(body);
    const email = parsed.email.trim().toLowerCase();

    // Per-email: no inbox flooding. Same "ok" reply either way (no account enumeration).
    const perEmail = await rateLimit(`auth:magic:email:${email}`, 3, 15 * 60_000);
    if (!perEmail.ok) {
      return NextResponse.json({ ok: true });
    }

    const service = createSupabaseServiceClient();

    // Existing, non-disabled accounts only. generateLink("magiclink") would create a
    // brand-new user for an unknown address, so never call it without this check.
    const { data: profile, error: profileError } = await service
      .from("profiles")
      .select("email, first_name, status")
      .eq("email", email)
      .maybeSingle();

    if (profileError) {
      console.warn("POST /api/auth/magic-link profile lookup failed", profileError.code);
      return NextResponse.json({ ok: true });
    }
    if (!profile || profile.status === "disabled") {
      return NextResponse.json({ ok: true });
    }

    const { data, error } = await service.auth.admin.generateLink({
      type: "magiclink",
      email,
    });
    const hashedToken = data?.properties?.hashed_token;
    if (error || !hashedToken) {
      console.warn("POST /api/auth/magic-link generateLink failed", error?.status, error?.code);
      return NextResponse.json({ ok: true });
    }

    const sent = await sendSignInLinkEmail({
      to: email,
      firstName: profile.first_name || "there",
      actionLink: buildSignInLink(hashedToken),
    });
    if (!sent.ok) {
      console.warn("POST /api/auth/magic-link email failed");
    }

    // Same response whether or not the account exists (no account enumeration).
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("POST /api/auth/magic-link", err);
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    return NextResponse.json({ error: "Could not send the sign-in link. Please try again." }, { status: 500 });
  }
}
