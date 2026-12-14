"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import {
  BILLING_UPDATED_EVENT,
  claimFreeTrial,
  dispatchBillingUpdated,
  loadUserBillingProfile,
} from "@/lib/billing";
import { playSubtleCue, triggerHaptic } from "@/lib/haptics-audio";
import {
  FREE_TRIAL_MODAL_DISMISS_PREFIX,
  ONBOARDING_STATE_CHANGED_EVENT,
  isOnboardingModalOpen,
  recordFreeTrialModalDismissed,
} from "@/lib/onboarding-state";
import {
  REFERRAL_UPDATED_EVENT,
  dispatchReferralUpdated,
} from "@/lib/referrals";
import { getFastSessionUser } from "@/lib/supabase";

const DISMISS_COOLDOWN_MS = 24 * 60 * 60 * 1000;

const EXCLUDED_PATHS = new Set([
  "/",
  "/login",
  "/register",
  "/reset-password",
  "/privacy",
  "/terms",
  "/refund",
  "/invite",
]);

function isExcludedRoute(pathname: string | null): boolean {
  if (!pathname) return true;
  const clean = pathname === "/" ? "/" : pathname.replace(/\/+$/, "");
  if (EXCLUDED_PATHS.has(clean)) return true;
  if (clean.startsWith("/invite/") || clean.startsWith("/u/")) return true;
  return false;
}

function wasRecentlyDismissed(userId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(`${FREE_TRIAL_MODAL_DISMISS_PREFIX}${userId}`);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

function formatExpiryDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function FreeTrialPopupModal() {
  const pathname = usePathname();
  const { toast } = useNotifications();

  const [userId, setUserId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [isActivating, setIsActivating] = useState(false);
  const [activatedExpiry, setActivatedExpiry] = useState<string | null>(null);
  const [hasActivated, setHasActivated] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  const evaluateEligibility = useCallback(async () => {
    if (isOnboardingModalOpen()) {
      setOpen(false);
      return;
    }
    if (isExcludedRoute(pathname)) {
      setOpen(false);
      return;
    }

    const user = await getFastSessionUser();
    if (!user) {
      setOpen(false);
      setUserId(null);
      return;
    }

    setUserId(user.id);
    if (wasRecentlyDismissed(user.id)) {
      return;
    }

    const billing = await loadUserBillingProfile(user.id);
    if (!billing.isPro && !billing.freeTrialClaimed) {
      setActivatedExpiry(null);
      setHasActivated(false);
      setErrorMsg("");
      setOpen(true);
    } else if (!hasActivated) {
      setOpen(false);
    }
  }, [hasActivated, pathname]);

  useEffect(() => {
    if (isExcludedRoute(pathname)) {
      const closeTimer = window.setTimeout(() => {
        setOpen(false);
      }, 0);
      return () => window.clearTimeout(closeTimer);
    }

    const delayTimer = window.setTimeout(() => {
      void evaluateEligibility();
    }, 800);

    const handleSync = async () => {
      const user = await getFastSessionUser();
      if (!user) {
        setOpen(false);
        return;
      }
      const billing = await loadUserBillingProfile(user.id);
      if ((billing.isPro || billing.freeTrialClaimed) && !hasActivated) {
        setOpen(false);
      }
    };

    const onUpdated = () => {
      void handleSync();
    };
    const onOnboardingStateChanged = () => {
      if (isOnboardingModalOpen()) {
        setOpen(false);
      } else {
        void evaluateEligibility();
      }
    };

    window.addEventListener(BILLING_UPDATED_EVENT, onUpdated);
    window.addEventListener(REFERRAL_UPDATED_EVENT, onUpdated);
    window.addEventListener(ONBOARDING_STATE_CHANGED_EVENT, onOnboardingStateChanged);

    return () => {
      window.clearTimeout(delayTimer);
      window.removeEventListener(BILLING_UPDATED_EVENT, onUpdated);
      window.removeEventListener(REFERRAL_UPDATED_EVENT, onUpdated);
      window.removeEventListener(ONBOARDING_STATE_CHANGED_EVENT, onOnboardingStateChanged);
    };
  }, [evaluateEligibility, hasActivated, pathname]);

  const handleDismiss = () => {
    triggerHaptic("light");
    recordFreeTrialModalDismissed(userId);
    setOpen(false);
    setHasActivated(false);
  };

  const handleActivate = async () => {
    if (isActivating) return;
    setIsActivating(true);
    setErrorMsg("");

    const res = await claimFreeTrial();
    setIsActivating(false);

    if (!res.ok) {
      setErrorMsg(
        res.schemaMissing
          ? "Free trial setup migration is still pending in Supabase."
          : res.error || "Could not activate your free Pro month right now."
      );
      return;
    }

    triggerHaptic("success");
    playSubtleCue("goal");
    setHasActivated(true);
    setActivatedExpiry(res.premiumExpiresAt ?? null);
    dispatchBillingUpdated();
    dispatchReferralUpdated();

    const expiryLabel = formatExpiryDate(res.premiumExpiresAt);
    toast.achievement(
      "🎉 1-Month Free Pro Activated!",
      expiryLabel
        ? `StudyTracker Pro unlocked until ${expiryLabel} — no card required.`
        : "30 days of StudyTracker Pro unlocked — no card required."
    );
  };

  if (!open) return null;

  const formattedExpiry = formatExpiryDate(activatedExpiry);

  return (
    <div
      style={{ animation: "st-backdrop-in 200ms ease-out forwards" }}
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="free-trial-popup-title"
        style={{ animation: "st-report-in 240ms cubic-bezier(0.16, 1, 0.3, 1) forwards" }}
        className="relative w-full max-w-md overflow-hidden rounded-3xl border border-emerald-400/30 bg-[#111113] p-5 shadow-[0_32px_90px_-18px_rgba(0,0,0,0.95)] sm:p-6"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-40 opacity-35"
          style={{
            background:
              "radial-gradient(ellipse at 50% 0%, rgba(16, 185, 129, 0.45), rgba(245, 158, 11, 0.16) 55%, transparent 80%)",
          }}
        />

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Close"
          className="absolute right-4 top-4 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.04] text-sm text-white/65 transition hover:border-white/25 hover:text-white"
        >
          &times;
        </button>

        {hasActivated ? (
          <div className="relative z-10 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-400/35 bg-emerald-500/15 text-2xl shadow-[0_0_24px_rgba(16,185,129,0.28)]">
              🎉
            </div>
            <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-300">
              Free Month Unlocked
            </p>
            <h2
              id="free-trial-popup-title"
              className="mt-1.5 text-xl font-bold tracking-tight text-white sm:text-2xl"
            >
              You&apos;re Now on StudyTracker Pro!
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/65 sm:text-sm">
              30 days of StudyTracker Pro are active with no card required
              {formattedExpiry ? ` (until ${formattedExpiry})` : ""}. Invite a friend for +1 more month or unlock the{" "}
              <strong className="text-amber-300">Golden $1/mo Pro coupon</strong>!
            </p>

            <div className="mt-6 flex flex-col gap-2.5">
              <Link
                href="/invite"
                onClick={handleDismiss}
                className="flex h-11 w-full items-center justify-center rounded-xl bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 px-4 text-sm font-semibold text-black transition hover:brightness-105"
              >
                Invite Friends for +1 More Month →
              </Link>
              <button
                type="button"
                onClick={handleDismiss}
                className="flex h-10 w-full items-center justify-center rounded-xl border border-white/15 bg-[#09090b] px-4 text-xs font-medium text-white/80 transition hover:border-white/30 hover:text-white"
              >
                Continue Studying
              </button>
            </div>
          </div>
        ) : (
          <div className="relative z-10">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold text-emerald-300">
              <span aria-hidden="true">🎁</span>
              <span>1-Month Free Pro &middot; No Card Required</span>
            </div>

            <h2
              id="free-trial-popup-title"
              className="mt-3 text-xl font-bold tracking-tight text-white sm:text-2xl"
            >
              Activate Your Free Month of Pro
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-white/60 sm:text-sm">
              Your account includes 30 days of StudyTracker Pro completely free — no credit card needed.
            </p>

            <ul className="mt-4 space-y-2 rounded-2xl border border-white/[0.08] bg-[#09090b]/90 p-3.5 text-xs text-white/80">
              <li className="flex items-start gap-2">
                <span className="mt-0.5 text-emerald-400">✓</span>
                <span>Unlimited subjects &amp; smart daily exam countdown pacing</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-0.5 text-emerald-400">✓</span>
                <span>Advanced deep work insights &amp; Screen Time Guard</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-0.5 text-emerald-400">✓</span>
                <span>Animated Pro badges, custom banners &amp; soundscapes</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="mt-0.5 text-amber-300">★</span>
                <span>
                  Plus unlock <strong className="text-white">+1 extra free month</strong> &amp; the{" "}
                  <strong className="text-amber-300">Golden $1/mo coupon</strong> in Invite
                </span>
              </li>
            </ul>

            {errorMsg && (
              <p className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {errorMsg}
              </p>
            )}

            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                disabled={isActivating}
                onClick={handleActivate}
                className="flex h-11 w-full items-center justify-center rounded-xl bg-white px-4 text-sm font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isActivating ? "Activating..." : "Activate 1 Month Free Pro"}
              </button>

              <div className="grid grid-cols-2 gap-2">
                <Link
                  href="/invite"
                  onClick={handleDismiss}
                  className="flex h-9 items-center justify-center rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 text-xs font-medium text-amber-200 transition hover:bg-amber-500/20"
                >
                  Open Invite &amp; Rewards
                </Link>
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="flex h-9 items-center justify-center rounded-xl border border-white/12 bg-[#09090b] px-3 text-xs font-medium text-white/65 transition hover:border-white/25 hover:text-white"
                >
                  Maybe Later
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
