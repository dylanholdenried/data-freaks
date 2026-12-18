"use client";

import { useEffect, useRef, useState } from "react";
import DealerAcqLogo from "@/components/brand/DealerAcqLogo";
import { archivo, ibmPlexMono, inter } from "@/lib/da-fonts";

type State = "ready" | "working" | "error" | "invalid";

/**
 * Landing page for the emailed sign-in link. The token is read from the URL and only
 * sent to the server when the person clicks the button (email scanners open links
 * automatically; signing in on page load would let them burn the one-time token).
 */
export default function SignInLinkPage() {
  const [state, setState] = useState<State>("ready");
  const [message, setMessage] = useState<string>("");
  const [tokenHash, setTokenHash] = useState<string | null>(null);

  const readOnce = useRef(false);

  useEffect(() => {
    // Read once: the address bar is cleared below, so a second run (React dev mode)
    // would otherwise see no token and wrongly show "Link not valid".
    if (readOnce.current) return;
    readOnce.current = true;
    const params = new URLSearchParams(window.location.search);
    const hash = params.get("token_hash");
    if (!hash) {
      setState("invalid");
      return;
    }
    setTokenHash(hash);
    // Remove the token from the address bar (and browser history).
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function signIn() {
    if (!tokenHash) return;
    setState("working");
    try {
      const res = await fetch("/api/auth/sign-in-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token_hash: tokenHash }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage(body?.error || "We couldn't sign you in with this link.");
        setState("error");
        return;
      }
      window.location.href = typeof body.next === "string" ? body.next : "/app";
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
        {state === "invalid" ? (
          <>
            <h1 className="text-xl font-semibold">Link not valid</h1>
            <p className="mt-3 text-sm text-white/70">
              This sign-in link is incomplete. Use the button in the email, or{" "}
              <a className="underline" href="/login">
                request a new link
              </a>
              .
            </p>
          </>
        ) : (
          <>
            <h1 className="text-xl font-semibold">Sign in to DealerACQ</h1>
            <p className="mt-3 text-sm text-white/70">Click below to finish signing in.</p>
            {state === "error" ? (
              <p className="mt-4 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
                {message}{" "}
                <a className="underline" href="/login">
                  Back to sign in
                </a>
              </p>
            ) : null}
            <button
              type="button"
              onClick={signIn}
              disabled={!tokenHash || state === "working"}
              className="mt-6 w-full rounded-xl bg-[#2f6bff] px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
            >
              {state === "working" ? "Signing in…" : "Sign in"}
            </button>
          </>
        )}
      </div>
    </main>
  );
}
