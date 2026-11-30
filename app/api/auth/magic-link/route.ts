import { NextResponse } from "next/server";
import { z } from "zod";
import { clientIpFromRequest, rateLimit, tooManyResponseInit } from "@/lib/rate-limit";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/route-handler";

const schema = z.object({
  email: z.string().email()
});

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

    const supabase = createSupabaseRouteHandlerClient();
    const body = await req.json();
    const parsed = schema.parse(body);

    // Per-email: no inbox flooding. Same "ok" reply either way (no account enumeration).
    const perEmail = await rateLimit(`auth:magic:email:${parsed.email}`, 3, 15 * 60_000);
    if (!perEmail.ok) {
      return NextResponse.json({ ok: true });
    }

    const { error } = await supabase.auth.signInWithOtp({
      email: parsed.email,
      options: {
        // Magic links are for existing accounts only; never create a user here.
        shouldCreateUser: false,
        emailRedirectTo: process.env.NEXT_PUBLIC_SITE_URL
          ? `${process.env.NEXT_PUBLIC_SITE_URL}/app`
          : undefined
      }
    });

    if (error) {
      // Same response whether or not the account exists (no account enumeration).
      console.warn("POST /api/auth/magic-link not sent", error.status, error.code);
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error("POST /api/auth/magic-link", err);
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    return NextResponse.json({ error: "Could not send the sign-in link. Please try again." }, { status: 500 });
  }
}

