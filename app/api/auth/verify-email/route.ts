import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { clientIpFromRequest, rateLimit, tooManyResponseInit } from "@/lib/rate-limit";

const schema = z.object({
  token_hash: z.string().min(10).max(500),
  type: z.enum(["signup", "magiclink"]),
});

/**
 * Confirms a sign-up email address (POST only, from the "Confirm my email" button,
 * so link-scanning bots can't consume the one-time token by opening the page).
 *
 * Uses a throwaway Supabase client that never stores a session: confirming the email
 * must not sign the requester in. They still wait for admin approval.
 */
export async function POST(req: Request) {
  const ip = clientIpFromRequest(req);
  const limited = await rateLimit(`auth:verify-email:ip:${ip}`, 10, 60_000);
  if (!limited.ok) {
    return NextResponse.json(
      { error: "Too many attempts. Please wait a minute and try again." },
      tooManyResponseInit(limited.retryAfterSec)
    );
  }

  let parsed: z.infer<typeof schema>;
  try {
    parsed = schema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "This confirmation link is invalid." }, { status: 400 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    return NextResponse.json({ error: "Email confirmation is unavailable right now." }, { status: 500 });
  }

  const supabase = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const { error } = await supabase.auth.verifyOtp({
    type: parsed.type,
    token_hash: parsed.token_hash,
  });

  if (error) {
    console.warn("POST /api/auth/verify-email failed", error.status, error.code);
    return NextResponse.json(
      {
        error:
          "This confirmation link has expired or was already used. If you haven't heard from us, contact dylan@dealeracq.com.",
      },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true });
}
