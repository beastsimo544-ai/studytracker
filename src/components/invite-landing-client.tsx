"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import {
  clearPendingReferralCode,
  dispatchReferralUpdated,
  lookupReferralCode,
  normalizeReferralCode,
  redeemReferralCode,
  savePendingReferralCode,
  type ReferralLookupResult,
} from "@/lib/referrals";
import { getFastSessionUser } from "@/lib/supabase";

export default function InviteLandingClient({ code }: { code: string }) {
  const router = useRouter();
  const { toast } = useNotifications();

  const normalizedCode = normalizeReferralCode(code);
  const [lookup, setLookup] = useState<ReferralLookupResult | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [signedInUserId, setSignedInUserId] = useState<string | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const [applyError, setApplyError] = useState("");
  const [appliedSuccess, setAppliedSuccess] = useState(false);

  useEffect(() => {
    let active = true;

    const load = async () => {
      if (normalizedCode) {
        savePendingReferralCode(normalizedCode);
      }

      const [lookupRes, user] = await Promise.all([
        lookupReferralCode(normalizedCode),
        getFastSessionUser(),
      ]);

      if (!active) return;
      setLookup(lookupRes);
      setSignedInUserId(user?.id ?? null);
      setIsLoading(false);
    };

    void load();

    return () => {
      active = false;
    };
  }, [normalizedCode]);

  const handleApplySignedIn = async () => {
    if (isApplying || !normalizedCode) return;
    setIsApplying(true);
    setApplyError("");

    const res = await redeemReferralCode(normalizedCode);
    setIsApplying(false);

    if (!res.ok) {
      setApplyError(res.error || "Could not apply referral code.");
      return;
    }

    clearPendingReferralCode();
    dispatchReferralUpdated();
    setAppliedSuccess(true);
    toast.success(
      "Referral invite applied!",
      res.referrerUsername
        ? `Linked to @${res.referrerUsername}. Study 5 days & 10 hours to unlock 1 Month Free Pro!`
        : "Study 5 days & 10 hours to unlock 1 Month Free Pro!"
    );
    router.push("/settings#referrals");
  };

  const displayCode = lookup?.code || normalizedCode;

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-10 sm:px-6 sm:py-16">
      <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-6 sm:p-8">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300">
          <span>🎁</span>
          <span>StudyTracker Friend Invite</span>
        </div>

        {isLoading ? (
          <div className="mt-5 space-y-3">
            <div className="h-7 w-2/3 animate-pulse rounded-lg bg-white/[0.06]" />
            <div className="h-4 w-full animate-pulse rounded bg-white/[0.05]" />
            <div className="h-11 w-full animate-pulse rounded-xl bg-white/[0.06]" />
          </div>
        ) : lookup?.valid ? (
          <>
            <h1 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
              {lookup.referrerUsername
                ? `@${lookup.referrerUsername} invited you to StudyTracker`
                : "You've been invited to StudyTracker"}
            </h1>

            <p className="mt-2.5 text-sm leading-relaxed text-white/65">
              Every new StudyTracker account starts with{" "}
              <span className="font-semibold text-emerald-300">
                1 Month of StudyTracker Pro Free
              </span>{" "}
              ready to activate on your Dashboard (no credit card required). Join
              with this invite link, and once you study{" "}
              <span className="font-semibold text-white">10 hours</span> across{" "}
              <span className="font-semibold text-white">5 distinct days</span>,
              your friend unlocks a bonus{" "}
              <span className="font-semibold text-emerald-300">
                1 Month Free Pro
              </span>{" "}
              too!
            </p>

            <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#09090b] px-4 py-3">
              <span className="text-xs text-white/50">Referral Code</span>
              <span className="font-mono text-sm font-bold tracking-wider text-emerald-300">
                {displayCode}
              </span>
            </div>

            {signedInUserId ? (
              <div className="mt-5 space-y-3">
                <button
                  type="button"
                  disabled={isApplying || appliedSuccess}
                  onClick={handleApplySignedIn}
                  className="h-11 w-full rounded-xl bg-white px-5 text-sm font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {appliedSuccess
                    ? "Invite Applied! Redirecting..."
                    : isApplying
                      ? "Applying Referral Code..."
                      : "Apply Referral Code"}
                </button>

                {applyError && (
                  <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                    {applyError}
                  </p>
                )}

                <div className="text-center">
                  <Link
                    href="/settings#referrals"
                    className="text-xs text-white/55 hover:text-white"
                  >
                    Open Referral Hub in Settings →
                  </Link>
                </div>
              </div>
            ) : (
              <div className="mt-6 space-y-3">
                <Link
                  href={`/register?ref=${encodeURIComponent(displayCode)}`}
                  className="flex h-11 w-full items-center justify-center rounded-xl bg-white px-5 text-sm font-semibold text-black transition hover:bg-white/90"
                >
                  Create Account &amp; Claim Invite
                </Link>

                <p className="text-center text-xs text-white/55">
                  Already created an account within the last 24h?{" "}
                  <Link
                    href={`/login?ref=${encodeURIComponent(displayCode)}`}
                    className="font-medium text-emerald-300 hover:underline"
                  >
                    Sign in to apply code
                  </Link>
                </p>
              </div>
            )}
          </>
        ) : (
          <>
            <h1 className="mt-4 text-2xl font-bold tracking-tight">
              Invite Code Not Found
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-white/60">
              {lookup?.schemaMissing
                ? "Referral invites are finishing setup on the server right now. You can still create an account and enter your friend's code in Settings."
                : `We couldn't find an account matching "${displayCode || "this code"}". Double-check the link with your friend or enter a different code during signup.`}
            </p>

            <div className="mt-6 flex flex-wrap gap-2.5">
              <Link
                href="/register"
                className="inline-flex h-10 flex-1 items-center justify-center rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90"
              >
                Create Account
              </Link>
              <Link
                href={signedInUserId ? "/dashboard" : "/login"}
                className="inline-flex h-10 flex-1 items-center justify-center rounded-xl border border-white/15 bg-[#09090b] px-4 text-xs font-semibold text-white/85 transition hover:border-white/30 hover:text-white"
              >
                {signedInUserId ? "Go to Dashboard" : "Sign In"}
              </Link>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
