"use client";

import { useEffect, useState } from "react";
import DealerAcqLogo from "@/components/brand/DealerAcqLogo";
import { archivo, ibmPlexMono, inter } from "@/lib/da-fonts";

type State = "ready" | "working" | "done" | "error" | "invalid";

/**
 * Landing page for the sign-up confirmation email. The token is read from the URL and
 * only sent to the server when the person clicks the button (email scanners open links
 * automatically; verifying on page load would let them burn the one-time token).
 */
export default function VerifyEmailPage() {
  const [state, setState] = useState<State>("ready");
  const [message, setMessage] = useState<string>("");
  const [token, setToken] = useState<{ token_hash: string; type: string } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tokenHash = params.get("token_hash");
    const type = params.get("type") || "signup";
    if (!tokenHash || (type !== "signup" && type !== "magiclink")) {
      setState("invalid");
      return;
    }
    setToken({ token_hash: tokenHash, type });
    // Remove the token from the address bar (and browser history).
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function confirm() {
    if (!token) return;
    setState("working");
    try {
      const res = await fetch("/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(token),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(body?.error || "We couldn't confirm your email.");
        setState("error");
        return;
      }
      setState("done");
    } catch {
      setMessage("We couldn't reach DealerACQ. Please try again.");
      setState("error");
    }
  }

  return (
    <main
      className={`flex min-h-screen items-center justify-center bg-[#0b0f17] px-4 text-white ${archivo.variable} ${inter.variable} ${ibmPlexMono.variable}`}
      style={{ fontFamily: "var(--font-da-body), system-ui, sans-serif" }}
    >
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-white/[0.03] p-8 shadow-xl">
        <div className="mb-6">
          <DealerAcqLogo href="/" responsive={false} />
        </div>
        {state === "done" ? (
          <>
            <h1 className="text-xl font-semibold">Email confirmed ✓</h1>
            <p className="mt-3 text-sm text-white/70">
              Thanks! Your request is now with the DealerACQ team. You&apos;ll get an email when
              your access is approved, then you can sign in at{" "}
              <a className="underline" href="/login">
                dealeracq.com/login
              </a>
              .
            </p>
          </>
        ) : state === "invalid" ? (
          <>
            <h1 className="text-xl font-semibold">Link not valid</h1>
            <p className="mt-3 text-sm text-white/70">
              This confirmation link is incomplete. Please use the button in the email we sent you.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-xl font-semibold">Confirm your email</h1>
            <p className="mt-3 text-sm text-white/70">
              Click below to confirm this is your email address for your DealerACQ access request.
            </p>
            {state === "error" ? (
              <p className="mt-4 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
                {message}
              </p>
            ) : null}
            <button
              type="button"
              onClick={confirm}
              disabled={!token || state === "working"}
              className="mt-6 w-full rounded-xl bg-[#2f6bff] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
            >
              {state === "working" ? "Confirming…" : "Confirm my email"}
            </button>
          </>
        )}
      </div>
    </main>
  );
}
