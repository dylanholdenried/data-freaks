import { NextResponse } from "next/server";
import { z } from "zod";
import { clientIpFromRequest, rateLimit, tooManyResponseInit } from "@/lib/rate-limit";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { sendPasswordResetEmail } from "@/lib/email/resend";
import { generatePasswordSetupLink } from "@/lib/auth/password-setup-link";

const schema = z.object({
  email: z.string().email(),
});

/**
 * "Forgot password?" from the login page: email a reset link to an existing account.
 *
 * Same link the admin "send password reset" uses (lands on /set-password, which only
 * redeems the token when the person submits the form, so email scanners can't burn it).
 * Same protections as the magic link: IP and per-email rate limits, and the same "ok"
 * reply whether or not the account exists (no account enumeration).
 */
export async function POST(req: Request) {
  try {
    const ip = clientIpFromRequest(req);
    const limited = await rateLimit(`auth:forgot:ip:${ip}`, 5, 60_000);
    if (!limited.ok) {
      return NextResponse.json(
        { error: "Too many reset requests. Please wait a minute and try again." },
        tooManyResponseInit(limited.retryAfterSec)
      );
    }

    const body = await req.json();
    const parsed = schema.parse(body);
    const email = parsed.email.trim().toLowerCase();

    const perEmail = await rateLimit(`auth:forgot:email:${email}`, 3, 15 * 60_000);
    if (!perEmail.ok) {
      return NextResponse.json({ ok: true });
    }

    const service = createSupabaseServiceClient();

    // Existing, non-disabled accounts only (generateLink must never create a user).
    const { data: profile, error: profileError } = await service
      .from("profiles")
      .select("email, first_name, status")
      .eq("email", email)
      .maybeSingle();

    if (profileError) {
      console.warn("POST /api/auth/forgot-password profile lookup failed", profileError.code);
      return NextResponse.json({ ok: true });
    }
    if (!profile || profile.status === "disabled") {
      return NextResponse.json({ ok: true });
    }

    const link = await generatePasswordSetupLink(service, email);
    if (!link.ok) {
      console.warn("POST /api/auth/forgot-password generateLink failed");
      return NextResponse.json({ ok: true });
    }

    const sent = await sendPasswordResetEmail({
      to: email,
      firstName: profile.first_name || "there",
      actionLink: link.actionLink,
    });
    if (!sent.ok) {
      console.warn("POST /api/auth/forgot-password email failed");
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("POST /api/auth/forgot-password", err);
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    return NextResponse.json(
      { error: "Could not send the reset email. Please try again." },
      { status: 500 }
    );
  }
}
