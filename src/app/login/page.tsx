"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  resolvePostLoginPath,
  sanitizeNextPath,
} from "@/lib/auth-redirect";
import {
  normalizeReferralCode,
  savePendingReferralCode,
} from "@/lib/referrals";
import { SITE_URL } from "@/lib/site-config";
import { supabase } from "@/lib/supabase";

function GoogleIcon() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.24 1.25-.96 2.3-2.04 3.01l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.47 0-.72-.06-1.41-.18-2.08H12z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.7 0 4.96-.9 6.62-2.43l-3.3-2.56c-.9.6-2.05.96-3.32.96-2.55 0-4.71-1.72-5.48-4.04H3.1v2.64A10 10 0 0 0 12 22z"
      />
      <path
        fill="#4A90E2"
        d="M6.52 13.93A6 6 0 0 1 6.2 12c0-.67.12-1.32.32-1.93V7.43H3.1A10 10 0 0 0 2 12c0 1.61.39 3.13 1.1 4.57l3.42-2.64z"
      />
      <path
        fill="#FBBC05"
        d="M12 6.03c1.47 0 2.79.5 3.83 1.5l2.87-2.87C16.95 3.03 14.7 2 12 2A10 10 0 0 0 3.1 7.43l3.42 2.64C7.29 7.75 9.45 6.03 12 6.03z"
      />
    </svg>
  );
}

export default function Login() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [isUnverifiedEmail, setIsUnverifiedEmail] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isOAuthLoading, setIsOAuthLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [isResetMode, setIsResetMode] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const refParam = params.get("ref");
    if (refParam) {
      savePendingReferralCode(normalizeReferralCode(refParam));
    }
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const normalizedEmail = email.trim().toLowerCase();
    setIsSubmitting(true);
    setIsUnverifiedEmail(false);
    setMessage("Logging in...");

    const { error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });

    if (error) {
      const lower = error.message.toLowerCase();
      if (lower.includes("email not confirmed")) {
        setIsUnverifiedEmail(true);
        setMessage(
          "Your email is not verified yet. Confirm the link in your inbox before signing in."
        );
      } else {
        setMessage(error.message);
      }
      setIsSubmitting(false);
      return;
    }

    setMessage("Login successful! Redirecting...");
    const nextParam =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("next")
        : null;
    let rawTimer: string | null = null;
    try {
      rawTimer = localStorage.getItem("studyTimer");
    } catch {
      rawTimer = null;
    }
    router.push(resolvePostLoginPath(nextParam, rawTimer));
    router.refresh();
  };

  const handleGoogleSignIn = async () => {
    if (isSubmitting || isOAuthLoading) return;
    setIsOAuthLoading(true);
    setIsUnverifiedEmail(false);
    setMessage("");

    const safeNext =
      typeof window !== "undefined"
        ? sanitizeNextPath(new URLSearchParams(window.location.search).get("next"))
        : null;
    const redirectTo =
      typeof window !== "undefined" && window.location.protocol.startsWith("http")
        ? `${window.location.origin}${safeNext || "/dashboard"}`
        : `${SITE_URL}/dashboard`;

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo },
    });

    if (error) {
      setIsOAuthLoading(false);
      setMessage(
        "Google sign-in isn't enabled right now or was cancelled. You can sign in with email below."
      );
    }
  };

  const handleResendVerification = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || isResending || resendCooldown > 0) return;

    setIsResending(true);
    const redirectUrl =
      typeof window !== "undefined" && window.location.protocol.startsWith("http")
        ? `${window.location.origin}/login`
        : undefined;

    const { error } = await supabase.auth.resend({
      type: "signup",
      email: normalizedEmail,
      options: redirectUrl ? { emailRedirectTo: redirectUrl } : undefined,
    });

    setIsResending(false);

    if (error) {
      setMessage(error.message);
      return;
    }

    setResendCooldown(60);
    setMessage(
      `Verification link resent to ${normalizedEmail}. Check your inbox and spam folder.`
    );
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) {
      setMessage("Please enter your email address.");
      return;
    }

    setIsSubmitting(true);
    setMessage("Sending reset link...");

    const redirectUrl =
      typeof window !== "undefined" && window.location.protocol.startsWith("http")
        ? `${window.location.origin}/reset-password`
        : undefined;

    const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
      redirectTo: redirectUrl,
    });

    setIsSubmitting(false);

    if (error) {
      setMessage(error.message);
      return;
    }

    setMessage(
      "Password reset link sent! Check your email inbox (and spam folder)."
    );
  };

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8 sm:px-6 sm:py-14">
      <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-7">
        {isResetMode ? (
          <>
            <h1 className="text-2xl font-bold tracking-tight">
              Reset password
            </h1>

            <p className="mt-1.5 text-xs leading-relaxed text-white/55 sm:text-sm">
              Enter your account email and we&apos;ll send you a password reset
              link.
            </p>

            <form onSubmit={handleForgotPassword} className="mt-6 space-y-4">
              <div>
                <label className="text-xs font-medium text-white/70">
                  Email
                </label>

                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                  className="mt-1.5 h-10 w-full rounded-xl border border-white/10 bg-[#09090b] px-3.5 text-sm outline-none focus:border-white/25"
                  placeholder="you@example.com"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="h-11 w-full rounded-xl bg-white px-5 text-sm font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? "Sending..." : "Send Reset Link"}
              </button>
            </form>

            {message && (
              <p className="mt-4 text-xs text-white/75 sm:text-sm">{message}</p>
            )}

            <button
              type="button"
              onClick={() => {
                setIsResetMode(false);
                setIsUnverifiedEmail(false);
                setMessage("");
              }}
              className="mt-5 text-xs font-medium text-white/65 hover:text-white"
            >
              ← Back to login
            </button>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-bold tracking-tight">Sign In</h1>

            <p className="mt-1.5 text-xs text-white/55 sm:text-sm">
              Sign in to sync your study sessions, streaks, and friends.
            </p>

            <button
              type="button"
              disabled={isSubmitting || isOAuthLoading}
              onClick={() => void handleGoogleSignIn()}
              className="mt-5 flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-white/15 bg-[#09090b] px-4 text-sm font-medium text-white transition hover:border-white/30 hover:bg-white/[0.04] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <GoogleIcon />
              <span>
                {isOAuthLoading ? "Connecting Google..." : "Continue with Google"}
              </span>
            </button>

            <div className="my-4 flex items-center gap-3">
              <div className="h-px flex-1 bg-white/10" />
              <span className="text-[11px] text-white/40">
                or continue with email
              </span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="text-xs font-medium text-white/70">
                  Email
                </label>

                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                  className="mt-1.5 h-10 w-full rounded-xl border border-white/10 bg-[#09090b] px-3.5 text-sm outline-none focus:border-white/25"
                  placeholder="you@example.com"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-white/70">
                    Password
                  </label>

                  <button
                    type="button"
                    onClick={() => {
                      setIsResetMode(true);
                      setIsUnverifiedEmail(false);
                      setMessage("");
                    }}
                    className="text-xs text-white/55 hover:text-white"
                  >
                    Forgot password?
                  </button>
                </div>

                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                  className="mt-1.5 h-10 w-full rounded-xl border border-white/10 bg-[#09090b] px-3.5 text-sm outline-none focus:border-white/25"
                  placeholder="Your password"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="h-11 w-full rounded-xl bg-white px-5 text-sm font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSubmitting ? "Signing in..." : "Sign In"}
              </button>
            </form>

            {isUnverifiedEmail && (
              <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-100">
                <p className="font-semibold text-amber-300">
                  Confirm your email address
                </p>
                <p className="mt-1 leading-relaxed text-amber-100/80">
                  {message}
                </p>
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={isResending || resendCooldown > 0}
                  className="mt-2.5 inline-flex h-8 items-center rounded-lg border border-amber-400/35 bg-amber-400/15 px-3 text-[11px] font-semibold text-amber-200 transition hover:bg-amber-400/25 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isResending
                    ? "Sending..."
                    : resendCooldown > 0
                      ? `Resend verification (${resendCooldown}s)`
                      : "Resend verification email"}
                </button>
              </div>
            )}

            {message && !isUnverifiedEmail && (
              <p className="mt-4 text-xs text-white/75 sm:text-sm">{message}</p>
            )}

            <p className="mt-5 text-center text-xs text-white/55 sm:text-sm">
              Don&apos;t have an account?{" "}
              <Link
                href="/register"
                className="font-medium text-white hover:underline"
              >
                Create account
              </Link>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
