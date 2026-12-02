"use client";

import { useEffect, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import {
  DEFAULT_BILLING_PROFILE,
  claimFreeTrial,
  dispatchBillingUpdated,
  loadUserBillingProfile,
  type BillingProfile,
} from "@/lib/billing";
import {
  REFERRAL_UPDATED_EVENT,
  dispatchReferralUpdated,
} from "@/lib/referrals";

function formatShortDate(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function FreeTrialBanner({ userId }: { userId: string | null }) {
  const { toast } = useNotifications();
  const [billing, setBilling] = useState<BillingProfile>(DEFAULT_BILLING_PROFILE);
  const [isLoading, setIsLoading] = useState(true);
  const [isActivating, setIsActivating] = useState(false);
  const [activatedExpiry, setActivatedExpiry] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (!userId) return;
    let active = true;

    const loadStatus = async () => {
      const profile = await loadUserBillingProfile(userId);
      if (!active) return;
      setBilling(profile);
      setIsLoading(false);
    };

    const handleUpdated = () => {
      void loadStatus();
    };

    window.addEventListener(REFERRAL_UPDATED_EVENT, handleUpdated);
    void loadStatus();

    return () => {
      active = false;
      window.removeEventListener(REFERRAL_UPDATED_EVENT, handleUpdated);
    };
  }, [userId]);

  const handleActivate = async () => {
    if (isActivating) return;
    setIsActivating(true);
    setErrorMsg("");

    const res = await claimFreeTrial();
    setIsActivating(false);

    if (!res.ok) {
      if (res.schemaMissing) {
        setErrorMsg(
          "Run supabase/migrations/20261201_free_trial_and_referral_update.sql in Supabase SQL Editor first."
        );
      } else {
        setErrorMsg(res.error || "Could not activate your free trial.");
      }
      return;
    }

    setActivatedExpiry(res.premiumExpiresAt ?? null);
    setBilling((prev) => ({
      ...prev,
      freeTrialClaimed: true,
      hasReferralPremium: true,
      isPro: true,
      premiumExpiresAt: res.premiumExpiresAt ?? prev.premiumExpiresAt,
    }));
    dispatchReferralUpdated();
    dispatchBillingUpdated();

    const expiryLabel = formatShortDate(res.premiumExpiresAt ?? null);
    toast.achievement(
      "🎉 1-Month Free Pro Activated!",
      expiryLabel
        ? `StudyTracker Pro unlocked until ${expiryLabel} — no card required.`
        : "30 days of StudyTracker Pro unlocked — no card required."
    );
  };

  if (!userId || isLoading) return null;

  if (billing.isComped || billing.plan === "pro") {
    return null;
  }

  if (billing.freeTrialClaimed && !activatedExpiry) {
    return null;
  }

  if (activatedExpiry || (billing.freeTrialClaimed && activatedExpiry !== null)) {
    const expiryLabel = formatShortDate(activatedExpiry);
    return (
      <section
        id="free-trial"
        className="mt-5 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 sm:mt-6 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-emerald-200">
              🎉 1-Month Free StudyTracker Pro Trial Active!
            </p>
            <p className="mt-1 text-xs text-emerald-100/80">
              Your free trial is unlocked with no card required
              {expiryLabel ? ` · active until ${expiryLabel}` : ""}.
            </p>
          </div>
          <span className="rounded-full border border-emerald-400/40 bg-emerald-400/15 px-3 py-1 text-xs font-semibold text-emerald-200">
            Pro Trial Active ✓
          </span>
        </div>
      </section>
    );
  }

  return (
    <section
      id="free-trial"
      className="mt-5 rounded-2xl border border-emerald-500/35 bg-gradient-to-r from-emerald-500/[0.12] via-[#111113] to-[#111113] p-4 shadow-[0_0_35px_-18px_rgba(16,185,129,0.4)] sm:mt-6 sm:p-5"
    >
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
            <span>🎁</span>
            <span>1-Month Free Trial &middot; No Card Required</span>
          </div>
          <h2 className="mt-2 text-base font-bold tracking-tight text-white sm:text-lg">
            Activate Your 1-Month Free StudyTracker Pro Trial
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-white/65 sm:text-sm">
            Every new StudyTracker account includes 30 days of Pro free. Unlock
            unlimited subjects, advanced analytics, Screen Time Guard, and custom
            profile effects in one click &mdash; no credit card needed.
          </p>
        </div>

        <button
          type="button"
          disabled={isActivating}
          onClick={handleActivate}
          className="inline-flex h-11 shrink-0 items-center justify-center rounded-xl bg-white px-5 text-xs font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
        >
          {isActivating ? "Activating..." : "Activate 1 Month Free Pro"}
        </button>
      </div>

      {errorMsg && (
        <p className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {errorMsg}
        </p>
      )}
    </section>
  );
}
