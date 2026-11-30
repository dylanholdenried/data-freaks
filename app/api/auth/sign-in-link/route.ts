import { NextResponse } from "next/server";
import { z } from "zod";
import { clientIpFromRequest, rateLimit, tooManyResponseInit } from "@/lib/rate-limit";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/route-handler";
import { loadActiveProfileRole, ownerAdminNeedsMfa } from "@/lib/mfa";

const schema = z.object({
  token_hash: z.string().min(10).max(500),
});

/**
 * Redeems an emailed sign-in link (POST only, from the "Sign in" button on
 * /sign-in-link) and starts a session. Link scanners only ever GET the page, so they
 * can't consume the one-time token.
 */
export async function POST(req: Request) {
  const ip = clientIpFromRequest(req);
  const limited = await rateLimit(`auth:sign-in-link:ip:${ip}`, 10, 60_000);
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
    return NextResponse.json({ error: "This sign-in link is invalid." }, { status: 400 });
  }

  try {
    const supabase = createSupabaseRouteHandlerClient();

    // Drop any other session in this browser before signing in as the link's owner.
    await supabase.auth.signOut({ scope: "local" });

    const { data, error } = await supabase.auth.verifyOtp({
      type: "magiclink",
      token_hash: parsed.token_hash,
    });

    if (error || !data.user) {
      console.warn("POST /api/auth/sign-in-link failed", error?.status, error?.code);
      return NextResponse.json(
        {
          error:
            "This sign-in link has expired or was already used. Request a new one from the sign-in page.",
        },
        { status: 400 }
      );
    }

    const role = await loadActiveProfileRole(supabase, data.user.id);
    const next = (await ownerAdminNeedsMfa(supabase, role)) ? "/mfa" : "/app";
    return NextResponse.json({ ok: true, next });
  } catch (err) {
    console.error("POST /api/auth/sign-in-link", err);
    return NextResponse.json({ error: "Sign-in failed. Please try again." }, { status: 500 });
  }
}
