"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  clearPendingReferralCode,
  lookupReferralCode,
  normalizeReferralCode,
  readPendingReferralCode,
  redeemReferralCode,
  savePendingReferralCode,
  type ReferralLookupResult,
} from "@/lib/referrals";
import { supabase } from "@/lib/supabase";

export default function Register() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [referralCode, setReferralCode] = useState("");
  const [referralLookup, setReferralLookup] =
    useState<ReferralLookupResult | null>(null);
  const [isCheckingCode, setIsCheckingCode] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [pendingEmail, setPendingEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    let active = true;

    const loadInitialRef = async () => {
      await Promise.resolve();
      if (!active || typeof window === "undefined") return;

      const params = new URLSearchParams(window.location.search);
      const refParam = params.get("ref");
      const normalized = refParam ? normalizeReferralCode(refParam) : null;

      if (normalized) {
        savePendingReferralCode(normalized);
        setReferralCode(normalized);
        return;
      }

      const saved = readPendingReferralCode();
      if (saved) {
        setReferralCode(saved);
      }
    };

    void loadInitialRef();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const cleaned = normalizeReferralCode(referralCode);
    if (!cleaned || cleaned.length < 4) {
      let active = true;
      void Promise.resolve().then(() => {
        if (active) {
          setReferralLookup(null);
          setIsCheckingCode(false);
        }
      });
      return () => {
        active = false;
      };
    }

    let active = true;
    const timer = window.setTimeout(async () => {
      setIsCheckingCode(true);
      const res = await lookupReferralCode(cleaned);
      if (!active) return;
      setReferralLookup(res);
      setIsCheckingCode(false);
    }, 300);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [referralCode]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setIsError(true);
      setMessage("Please enter a valid email address.");
      return;
    }

    if (password.length < 8) {
      setIsError(true);
      setMessage("Password must be at least 8 characters long.");
      return;
    }

    setIsSubmitting(true);
    setIsError(false);
    setNeedsVerification(false);
    setMessage("Creating account...");

    const cleanedReferralCode = normalizeReferralCode(referralCode);
    const redirectTo =
      typeof window !== "undefined" && window.location.protocol.startsWith("http")
        ? `${window.location.origin}/login`
        : undefined;

    const signUpOptions: {
      emailRedirectTo?: string;
      data?: Record<string, string>;
    } = {};
    if (redirectTo) {
      signUpOptions.emailRedirectTo = redirectTo;
    }
    if (cleanedReferralCode) {
      signUpOptions.data = { referral_code: cleanedReferralCode };
      savePendingReferralCode(cleanedReferralCode);
    }

    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options:
        Object.keys(signUpOptions).length > 0 ? signUpOptions : undefined,
    });

    if (error) {
      setIsSubmitting(false);
      setIsError(true);
      setMessage(error.message);
      return;
    }

    // Supabase returns empty identities when email is already registered with confirmation enabled
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      setIsSubmitting(false);
      setIsError(true);
      setMessage(
        "An account with this email already exists. Try signing in or resetting your password."
      );
      return;
    }

    if (data.session && cleanedReferralCode) {
      await redeemReferralCode(cleanedReferralCode);
      clearPendingReferralCode();
    }

    setIsSubmitting(false);

    if (data.user && !data.session) {
      setNeedsVerification(true);
      setPendingEmail(normalizedEmail);
      setResendCooldown(60);
      setIsError(false);
      setMessage(
        `We sent a confirmation link to ${normalizedEmail}. Verify your email before signing in.`
      );
      return;
    }

    setIsError(false);
    setMessage("Account created! You can now sign in.");
  };

  const handleResendVerification = async () => {
    if (!pendingEmail || isResending || resendCooldown > 0) return;
    setIsResending(true);

    const redirectTo =
      typeof window !== "undefined" && window.location.protocol.startsWith("http")
        ? `${window.location.origin}/login`
        : undefined;

    const { error } = await supabase.auth.resend({
      type: "signup",
      email: pendingEmail,
      options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
    });

    setIsResending(false);

    if (error) {
      setIsError(true);
      setMessage(error.message);
      return;
    }

    setIsError(false);
    setResendCooldown(60);
    setMessage(
      `Verification email resent to ${pendingEmail}. Check your inbox and spam folder.`
    );
  };

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8 sm:px-6 sm:py-14">
      <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-7">
        <h1 className="text-2xl font-bold tracking-tight">Create Account</h1>

        <p className="mt-1.5 text-xs text-white/55 sm:text-sm">
          Sign up to save your study sessions and build streaks.
        </p>

        <form onSubmit={handleRegister} className="mt-6 space-y-4">
          <div>
            <label className="text-xs font-medium text-white/70">Email</label>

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
            <label className="text-xs font-medium text-white/70">
              Password
            </label>

            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              required
              minLength={8}
              className="mt-1.5 h-10 w-full rounded-xl border border-white/10 bg-[#09090b] px-3.5 text-sm outline-none focus:border-white/25"
              placeholder="At least 8 characters"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="register-referral-code"
                className="text-xs font-medium text-white/70"
              >
                Referral code <span className="text-white/40">(optional)</span>
              </label>
              {isCheckingCode && (
                <span className="text-[11px] text-white/45">Checking...</span>
              )}
            </div>

            <input
              id="register-referral-code"
              type="text"
              value={referralCode}
              onChange={(e) =>
                setReferralCode(e.target.value.toUpperCase().replace(/\s+/g, ""))
              }
              maxLength={24}
              className="mt-1.5 h-10 w-full rounded-xl border border-white/10 bg-[#09090b] px-3.5 font-mono text-sm uppercase tracking-wider outline-none focus:border-white/25"
              placeholder="STUDY-XXXX"
            />

            {!isCheckingCode && referralLookup?.valid && (
              <p className="mt-1.5 text-[11px] text-emerald-300">
                ✓ Valid invite
                {referralLookup.referrerUsername
                  ? ` from @${referralLookup.referrerUsername}`
                  : ""}{" "}
                &mdash; plus your 1-month free Pro welcome trial is waiting on
                the Dashboard (no card needed).
              </p>
            )}

            {!isCheckingCode &&
              normalizeReferralCode(referralCode).length >= 4 &&
              referralLookup &&
              !referralLookup.valid &&
              !referralLookup.schemaMissing && (
                <p className="mt-1.5 text-[11px] text-amber-300/90">
                  Referral code not found — double-check with your friend or leave blank.
                </p>
              )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="h-11 w-full rounded-xl bg-white px-5 text-sm font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Creating account..." : "Create Account"}
          </button>
        </form>

        {needsVerification && (
          <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-100">
            <p className="font-semibold text-emerald-300">
              Email verification required
            </p>
            <p className="mt-1 leading-relaxed text-emerald-100/80">
              Click the link we sent to{" "}
              <span className="font-medium text-white">{pendingEmail}</span> to
              activate your account. Check spam/promotions if it doesn&apos;t
              appear within a minute.
            </p>
            <button
              type="button"
              onClick={handleResendVerification}
              disabled={isResending || resendCooldown > 0}
              className="mt-2.5 inline-flex h-8 items-center rounded-lg border border-emerald-400/35 bg-emerald-400/15 px-3 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-400/25 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isResending
                ? "Sending..."
                : resendCooldown > 0
                  ? `Resend email (${resendCooldown}s)`
                  : "Resend verification email"}
            </button>
          </div>
        )}

        {message && !needsVerification && (
          <p
            className={`mt-4 text-xs sm:text-sm ${
              isError ? "text-rose-300" : "text-white/75"
            }`}
          >
            {message}
          </p>
        )}

        <p className="mt-5 text-center text-xs text-white/55 sm:text-sm">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-medium text-white hover:underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
