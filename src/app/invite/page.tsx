"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import GoldenCouponCard from "@/components/golden-coupon-card";
import { useNotifications } from "@/components/notification-provider";
import ReferralHubCard from "@/components/referral-hub-card";
import {
  BILLING_UPDATED_EVENT,
  DEFAULT_BILLING_PROFILE,
  loadUserBillingProfile,
  type BillingProfile,
} from "@/lib/billing";
import {
  REFERRAL_UPDATED_EVENT,
  buildInviteUrl,
  loadReferralSummary,
  type ReferralSummary,
} from "@/lib/referrals";
import { getFastSessionUser } from "@/lib/supabase";

export default function InvitePage() {
  const router = useRouter();
  const { toast } = useNotifications();
  const [userId, setUserId] = useState<string | null>(null);
  const [billing, setBilling] = useState<BillingProfile>(DEFAULT_BILLING_PROFILE);
  const [referralSummary, setReferralSummary] = useState<ReferralSummary | null>(
    null
  );
  const [isLoading, setIsLoading] = useState(true);

  const loadInviteData = useCallback(async () => {
    const user = await getFastSessionUser();
    if (!user) {
      router.push("/login?next=/invite");
      return;
    }

    setUserId(user.id);
    const [nextBilling, nextSummary] = await Promise.all([
      loadUserBillingProfile(user.id),
      loadReferralSummary(),
    ]);
    setBilling(nextBilling);
    setReferralSummary(nextSummary.data);
    setIsLoading(false);
  }, [router]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (!active) return;
      await loadInviteData();
    };
    const handleUpdated = () => {
      void loadInviteData();
    };
    void init();
    window.addEventListener(BILLING_UPDATED_EVENT, handleUpdated);
    window.addEventListener(REFERRAL_UPDATED_EVENT, handleUpdated);
    return () => {
      active = false;
      window.removeEventListener(BILLING_UPDATED_EVENT, handleUpdated);
      window.removeEventListener(REFERRAL_UPDATED_EVENT, handleUpdated);
    };
  }, [loadInviteData]);

  const handleCopyInviteLink = async () => {
    if (!referralSummary?.referral_code) {
      router.push("/friends");
      return;
    }
    const url = buildInviteUrl(referralSummary.referral_code);
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Invite link copied!", url);
    } catch {
      toast.error("Copy failed", "Use the Copy Link button above.");
    }
  };

  if (isLoading) {
    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <div className="h-28 animate-pulse rounded-2xl border border-white/[0.08] bg-[#111113]" />
        <div className="mt-4 h-72 animate-pulse rounded-2xl border border-white/[0.08] bg-[#111113]" />
        <div className="mt-4 h-64 animate-pulse rounded-2xl border border-amber-400/25 bg-[#111113]" />
      </main>
    );
  }

  if (!userId) return null;

  const formattedExpiry = billing.premiumExpiresAt
    ? new Date(billing.premiumExpiresAt).toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
      {/* Header */}
      <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                🎁 Invite &amp; Free Pro Rewards
              </h1>
              {billing.isPro ? (
                <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                  {billing.plan === "pro" || billing.isComped
                    ? "Pro Member ✓"
                    : formattedExpiry
                      ? `Free Pro Active until ${formattedExpiry}`
                      : "Free Pro Active ✓"}
                </span>
              ) : !billing.freeTrialClaimed ? (
                <span className="rounded-full border border-sky-400/35 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-sky-200">
                  1-Month Free Trial Ready
                </span>
              ) : (
                <span className="rounded-full border border-white/15 bg-white/[0.05] px-2.5 py-0.5 text-[11px] font-medium text-white/75">
                  Free Plan
                </span>
              )}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-white/60 sm:text-sm">
              Activate your free Pro month with no credit card, earn another free month when a friend joins and studies, and unlock the{" "}
              <strong className="text-amber-300">golden $1/month Pro coupon</strong>{" "}
              when 5 invited friends complete the study requirements.
            </p>
          </div>

          <Link
            href="/pricing"
            className="inline-flex h-9 shrink-0 items-center rounded-xl border border-white/15 bg-[#09090b] px-3.5 text-xs font-medium text-white/85 transition hover:border-white/30 hover:text-white"
          >
            View Pro Plans →
          </Link>
        </div>

        {/* 3-Step Overview */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-emerald-300">
              1. Free Month (No Card)
            </p>
            <p className="mt-0.5 text-[11px] text-white/65">
              1-tap 30-day Pro trial on any account.
            </p>
          </div>
          <div className="rounded-xl border border-sky-400/20 bg-sky-500/[0.06] px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-sky-300">
              2. Invite a Friend (+1 Mo)
            </p>
            <p className="mt-0.5 text-[11px] text-white/65">
              Bonus month when an invite logs 5 days &amp; 10 hrs.
            </p>
          </div>
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/[0.08] px-3.5 py-2.5">
            <p className="text-[11px] font-semibold text-amber-300">
              3. Golden 5 Invites ($1/mo)
            </p>
            <p className="mt-0.5 text-[11px] text-white/65">
              5 invited friends finish 5d &amp; 10h to unlock a $1/mo coupon.
            </p>
          </div>
        </div>
      </section>

      {/* Main Free Pro Trial + Refer-a-Friend */}
      <ReferralHubCard userId={userId} id="invite-rewards" />

      {/* Golden 5 Active Friends -> STUDY1 $1/month */}
      <div className="mt-4">
        <GoldenCouponCard
          userId={userId}
          referrerReferrals={referralSummary?.referrer_referrals}
          onCopyInviteLink={() => void handleCopyInviteLink()}
        />
      </div>
    </main>
  );
}
