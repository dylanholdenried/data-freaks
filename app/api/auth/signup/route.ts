import { NextResponse } from "next/server";
import { z } from "zod";
import { sendSignupRequestNotificationEmail } from "@/lib/email/resend";
import { clientIpFromRequest, rateLimit } from "@/lib/rate-limit";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

const signupSchema = z.object({
  first_name: z.string().min(1),
  last_name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(8),
  dealer_group_mode: z.enum(["new", "existing"]),
  dealer_group_name: z.string().trim().min(1),
  title: z.string().optional(),
  number_of_stores: z.number().int().positive().optional(),
  website: z.string().min(3).optional()
});

export async function POST(req: Request) {
  // Service-role client: must use auth.admin.createUser (not auth.signUp).
  // signUp attaches a user session on this client, so later inserts run as the
  // new user and hit profiles RLS (no public insert policy).
  const supabase = createSupabaseServiceClient();

  try {
    const ip = clientIpFromRequest(req);
    const limited = rateLimit(`auth:signup:${ip}`, 5, 60 * 60_000);
    if (!limited.ok) {
      return NextResponse.json(
        { error: "Too many signup attempts. Try again later." },
        { status: 429, headers: { "Retry-After": String(limited.retryAfterSec) } }
      );
    }

    const body = await req.json();
    const parsed = signupSchema.parse(body);
    const email = parsed.email.trim().toLowerCase();

    // 1) Create auth user without switching the service client session.
    // Leave email unconfirmed until they verify — reduces abuse of open signup.
    const { data: createData, error: createError } = await supabase.auth.admin.createUser({
      email,
      password: parsed.password,
      email_confirm: false,
      user_metadata: {
        first_name: parsed.first_name,
        last_name: parsed.last_name
      }
    });

    if (createError) {
      // Generic on purpose: never confirm whether an email already has an account.
      console.warn("POST /api/auth/signup createUser failed", createError.status, createError.code);
      return NextResponse.json(
        {
          error:
            "We couldn't submit this request. If you already have a DealerACQ account, sign in or reset your password instead.",
        },
        { status: 400 }
      );
    }

    const user = createData.user;
    if (!user) {
      return NextResponse.json({ error: "User was not created" }, { status: 400 });
    }

    // 2) Create pending profile (no dealer_group_id yet) — service role bypasses RLS.
    // Use insert (not upsert on user_id): production may lack a unique constraint on user_id.
    const { error: profileError } = await supabase.from("profiles").insert({
      // Supports legacy schema where profiles.id references auth.users.id
      id: user.id,
      user_id: user.id,
      email,
      first_name: parsed.first_name,
      last_name: parsed.last_name,
      role: "store_admin",
      status: "requested"
    });

    if (profileError) {
      console.error("Error creating profile", profileError);
      // Roll back orphaned auth user so retry can succeed
      await supabase.auth.admin.deleteUser(user.id).catch(() => undefined);
      return NextResponse.json(
        { error: "We couldn't submit this request. Please try again." },
        { status: 500 }
      );
    }

    // 3) Register dealer group request (new or existing).
    // Never auto-link dealer_group_id — admins provision manually.
    const { error: requestError } = await supabase.from("dealer_group_requests").insert({
      first_name: parsed.first_name,
      last_name: parsed.last_name,
      email,
      phone: null,
      dealer_group_name: parsed.dealer_group_name,
      title: parsed.title ?? null,
      number_of_stores:
        parsed.dealer_group_mode === "new" ? (parsed.number_of_stores ?? null) : null,
      website: parsed.dealer_group_mode === "new" ? (parsed.website ?? null) : null,
      requested_user_id: user.id,
      request_mode: parsed.dealer_group_mode,
      status: "pending",
      notes:
        parsed.dealer_group_mode === "existing"
          ? `Requested access to existing group: ${parsed.dealer_group_name}; auth_user_id=${user.id}`
          : `New dealer group request: ${parsed.dealer_group_name}; auth_user_id=${user.id}`
    });

    if (requestError) {
      console.error("Error creating dealer_group_request", requestError);
      // Roll back auth + profile so the email can be reused on retry
      await supabase.from("profiles").delete().eq("user_id", user.id);
      await supabase.auth.admin.deleteUser(user.id).catch(() => undefined);
      return NextResponse.json(
        { error: "We couldn't submit this request. Please try again." },
        { status: 500 }
      );
    }

    // Notify ops; never block signup on email delivery failure.
    const notify = await sendSignupRequestNotificationEmail({
      firstName: parsed.first_name,
      lastName: parsed.last_name,
      email,
      title: parsed.title ?? null,
      dealerGroupMode: parsed.dealer_group_mode,
      dealerGroupName: parsed.dealer_group_name,
      numberOfStores: parsed.number_of_stores ?? null,
      website: parsed.website ?? null,
    });
    if (!notify.ok) {
      console.error("Signup notification email failed:", notify.error);
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error(err);
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}

