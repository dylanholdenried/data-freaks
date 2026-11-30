import { NextResponse } from "next/server";
import { z } from "zod";
import { clientIpFromRequest, failureLimit, rateLimit, tooManyResponseInit } from "@/lib/rate-limit";
import { isPlatformStaff } from "@/lib/roles";
import { loadActiveProfileRole } from "@/lib/mfa";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/route-handler";

const schema = z.object({
  factorId: z.string().min(1),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code"),
});

export async function POST(req: Request) {
  const ip = clientIpFromRequest(req);
  const limited = await rateLimit(`auth:mfa-verify:ip:${ip}`, 10, 60_000);
  if (!limited.ok) {
    return NextResponse.json(
      { error: "Too many codes tried. Wait a minute and try again." },
      tooManyResponseInit(limited.retryAfterSec)
    );
  }

  const supabase = createSupabaseRouteHandlerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  // Per-account: a stolen password can't be paired with code guessing.
  const accountKey = `auth:mfa-verify:user:${user.id}`;
  const MFA_WINDOW_MS = 15 * 60_000;
  const acct = await failureLimit.isBlocked(accountKey, 5, MFA_WINDOW_MS);
  if (!acct.ok) {
    return NextResponse.json(
      { error: "Too many incorrect codes. Please wait 15 minutes and try again." },
      tooManyResponseInit(acct.retryAfterSec)
    );
  }

  const role = await loadActiveProfileRole(supabase, user.id);
  if (!isPlatformStaff(role)) {
    return NextResponse.json({ error: "MFA is only required for platform admin accounts." }, { status: 403 });
  }

  let parsed: z.infer<typeof schema>;
  try {
    parsed = schema.parse(await req.json());
  } catch (err) {
    const message = err instanceof z.ZodError ? err.issues[0]?.message : "Invalid code";
    return NextResponse.json({ error: message ?? "Invalid code" }, { status: 400 });
  }

  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: parsed.factorId,
    code: parsed.code,
  });

  if (error) {
    await failureLimit.recordFailure(accountKey, MFA_WINDOW_MS);
    return NextResponse.json(
      { error: "That code is not valid. Try the current code from your authenticator app." },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, next: "/app" });
}
