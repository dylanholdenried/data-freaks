import { NextResponse } from "next/server";
import { z } from "zod";
import { clientIpFromRequest, failureLimit, rateLimit, tooManyResponseInit } from "@/lib/rate-limit";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/route-handler";
import { ownerAdminNeedsMfa, loadActiveProfileRole } from "@/lib/mfa";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6)
});

/** Wrong passwords allowed per account before a 15-minute pause. */
const ACCOUNT_FAILURES = 5;
const ACCOUNT_WINDOW_MS = 15 * 60_000;

export async function POST(req: Request) {
  try {
    const ip = clientIpFromRequest(req);
    const limited = await rateLimit(`auth:login:ip:${ip}`, 20, 60_000);
    if (!limited.ok) {
      return NextResponse.json(
        { error: "Too many sign-in attempts. Please wait a minute and try again." },
        tooManyResponseInit(limited.retryAfterSec)
      );
    }

    const supabase = createSupabaseRouteHandlerClient();
    const body = await req.json();
    const parsed = loginSchema.parse(body);

    // Per-account: stops password guessing even when it comes from many IPs.
    const accountKey = `auth:login:acct:${parsed.email}`;
    const acct = await failureLimit.isBlocked(accountKey, ACCOUNT_FAILURES, ACCOUNT_WINDOW_MS);
    if (!acct.ok) {
      return NextResponse.json(
        { error: "Too many incorrect attempts. Please wait 15 minutes, or reset your password." },
        tooManyResponseInit(acct.retryAfterSec)
      );
    }

    const { error } = await supabase.auth.signInWithPassword({
      email: parsed.email,
      password: parsed.password
    });

    if (error) {
      // Supabase returns this when the server cannot complete HTTPS to *.supabase.co
      // (DNS, firewall, VPN, paused project, bad URL, etc.) — not "wrong password".
      const msg = error.message ?? "";
      if (
        msg === "fetch failed" ||
        /fetch failed/i.test(msg) ||
        msg.includes("ECONNREFUSED") ||
        msg.includes("ENOTFOUND")
      ) {
        return NextResponse.json(
          {
            error:
              "Could not reach Supabase from your dev server. Check: (1) NEXT_PUBLIC_SUPABASE_URL has no typo and no trailing slash, (2) project is not paused in Supabase Dashboard, (3) VPN/firewall allows HTTPS to *.supabase.co, (4) restart `npm run dev` after changing .env.local."
          },
          { status: 503 }
        );
      }
      // One generic message for every sign-in failure (wrong password, unknown email,
      // unconfirmed email...) so the response never reveals whether an account exists.
      console.warn("POST /api/auth/login rejected", error.status, error.code);
      await failureLimit.recordFailure(accountKey, ACCOUNT_WINDOW_MS);
      return NextResponse.json({ error: "Incorrect email or password." }, { status: 400 });
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    const role = user ? await loadActiveProfileRole(supabase, user.id) : null;
    const next =
      user && (await ownerAdminNeedsMfa(supabase, role)) ? "/mfa" : "/app";

    return NextResponse.json({ ok: true, next });
  } catch (err: any) {
    console.error("POST /api/auth/login", err);
    if (err instanceof z.ZodError) {
      return NextResponse.json({ error: "Incorrect email or password." }, { status: 400 });
    }
    // Details stay in the server log; the browser gets a generic message.
    return NextResponse.json({ error: "Sign-in failed. Please try again." }, { status: 500 });
  }
}

