"use client";

import { Capacitor } from "@capacitor/core";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import { IS_PLAY_STORE_BUILD } from "@/lib/app-version";
import {
  BILLING_UPDATED_EVENT,
  DEFAULT_BILLING_PROFILE,
  dispatchBillingUpdated,
  loadUserBillingProfile,
  openPaddleBillingPortal,
  type BillingProfile,
} from "@/lib/billing";
import { loadCachedCountryCode } from "@/lib/country-sync";
import { redeemGiftPromoCode } from "@/lib/promo-codes";
import {
  REFERRAL_UPDATED_EVENT,
  dispatchReferralUpdated,
} from "@/lib/referrals";
import { resolveRegionalProPricing } from "@/lib/regional-pricing";
import { PRICING, SUPPORT_EMAIL } from "@/lib/site-config";

function formatDateLabel(iso: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function BillingSettingsCard({ userId }: { userId: string }) {
  const { toast } = useNotifications();
  const [billing, setBilling] = useState<BillingProfile>(DEFAULT_BILLING_PROFILE);
  const [isLoading, setIsLoading] = useState(true);
  const [isNativeApp, setIsNativeApp] = useState(false);
  const [countryCode, setCountryCode] = useState<string | null>(null);
  const [checkoutSuccess, setCheckoutSuccess] = useState(false);
  const [openingPortal, setOpeningPortal] = useState(false);
  const [giftCodeInput, setGiftCodeInput] = useState("");
  const [isRedeemingGift, setIsRedeemingGift] = useState(false);
  const [giftFeedback, setGiftFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    const timers: number[] = [];

    const init = async () => {
      await Promise.resolve();
      if (!active) return;

      setIsNativeApp(Capacitor.isNativePlatform());
      setCountryCode(loadCachedCountryCode(userId));

      const params = new URLSearchParams(window.location.search);
      const isSuccess = params.get("checkout") === "success";
      if (isSuccess) {
        setCheckoutSuccess(true);
        toast.success(
          "Payment received!",
          "Syncing your StudyTracker Pro status..."
        );
      }

      const initial = await loadUserBillingProfile(userId);
      if (active) {
        setBilling(initial);
        setIsLoading(false);
      }

      if (isSuccess && !initial.isPro) {
        const refresh = async () => {
          const updated = await loadUserBillingProfile(userId);
          if (active) {
            setBilling(updated);
          }
        };
        timers.push(window.setTimeout(refresh, 2000));
        timers.push(window.setTimeout(refresh, 5000));
      }
    };

    const handleReferralUpdated = async () => {
      const updated = await loadUserBillingProfile(userId);
      if (active) {
        setBilling(updated);
      }
    };

    window.addEventListener(REFERRAL_UPDATED_EVENT, handleReferralUpdated);
    window.addEventListener(BILLING_UPDATED_EVENT, handleReferralUpdated);
    init();

    return () => {
      active = false;
      window.removeEventListener(REFERRAL_UPDATED_EVENT, handleReferralUpdated);
      window.removeEventListener(BILLING_UPDATED_EVENT, handleReferralUpdated);
      for (const timer of timers) {
        window.clearTimeout(timer);
      }
    };
  }, [userId, toast]);

  const handleOpenPortal = async () => {
    if (openingPortal) return;
    setOpeningPortal(true);
    const result = await openPaddleBillingPortal();
    setOpeningPortal(false);

    if (result.error || !result.url) {
      toast.error(
        "Could not open billing portal",
        result.error || `Please email ${SUPPORT_EMAIL} for billing help.`
      );
      return;
    }

    window.open(result.url, "_blank", "noopener,noreferrer");
  };

  const handleRedeemGiftCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = giftCodeInput.trim().toUpperCase().replace(/\s+/g, "");
    if (!cleaned || isRedeemingGift) return;

    setIsRedeemingGift(true);
    setGiftFeedback(null);
    const res = await redeemGiftPromoCode(cleaned);
    setIsRedeemingGift(false);

    if (!res.ok) {
      setGiftFeedback({
        ok: false,
        text: res.error || "Could not redeem gift code.",
      });
      return;
    }

    const updated = await loadUserBillingProfile(userId);
    setBilling(updated);
    dispatchBillingUpdated();
    dispatchReferralUpdated();
    setGiftCodeInput("");

    const rewardLabel = res.isLifetime
      ? "Lifetime VIP Pro unlocked!"
      : `${res.durationDays ?? 30} days of free Pro added!`;
    setGiftFeedback({ ok: true, text: `🎉 ${rewardLabel}` });
    toast.achievement("🎁 Gift Code Redeemed!", rewardLabel);
  };

  const regionalPricing = resolveRegionalProPricing(countryCode);
  const formattedEndDate = formatDateLabel(billing.currentPeriodEnd);
  const formattedReferralEndDate = formatDateLabel(billing.premiumExpiresAt);

  return (
    <section className="mt-4 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">Plan &amp; Billing</h2>
            {!isLoading && (
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  billing.isPro
                    ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                    : "border-white/15 bg-white/[0.04] text-white/75"
                }`}
              >
                {billing.isComped
                  ? "Pro · Lifetime VIP"
                  : billing.plan === "pro"
                    ? "StudyTracker Pro"
                    : billing.hasReferralPremium
                      ? billing.freeTrialClaimed
                        ? "Pro · Free Trial Active"
                        : "Pro · Free Reward"
                      : "Free Plan"}
              </span>
            )}
          </div>

          <p className="mt-1 text-xs leading-relaxed text-white/55">
            {isLoading
              ? "Checking your subscription status..."
              : billing.isComped
                ? "Complimentary StudyTracker Pro access enabled — no billing required."
                : billing.plan === "pro"
                  ? billing.subscriptionStatus === "past_due"
                    ? "Your latest renewal needs payment attention. Update your card in the billing portal."
                    : billing.cancelAtPeriodEnd && formattedEndDate
                      ? `Pro remains active until ${formattedEndDate}, when cancellation takes effect.`
                      : formattedEndDate
                        ? `Active subscription · Next renewal on ${formattedEndDate}.`
                        : "Your StudyTracker Pro subscription is active."
                  : billing.hasReferralPremium
                    ? formattedReferralEndDate
                      ? `Free StudyTracker Pro active until ${formattedReferralEndDate} (no card required).`
                      : "Free StudyTracker Pro active (no card required)."
                    : IS_PLAY_STORE_BUILD && isNativeApp
                      ? "You are on the Free plan. Activate your free trial, invite friends, or redeem a gift code below."
                      : `You are on the Free plan. Upgrade anytime to ${PRICING.pro.name} (${regionalPricing.monthlyPriceLabel}/mo or ${regionalPricing.yearlyPriceLabel}/yr) on the web.`}
          </p>

          {!isLoading &&
            billing.plan === "pro" &&
            !billing.isComped &&
            billing.hasReferralPremium &&
            formattedReferralEndDate && (
              <p className="mt-1 text-[11px] text-emerald-300/90">
                Referral bonus Pro credits banked until {formattedReferralEndDate}.
              </p>
            )}
        </div>

        {!isNativeApp && !isLoading && (
          <div className="flex flex-wrap items-center gap-2">
            {billing.paddleCustomerId && (
              <button
                type="button"
                disabled={openingPortal}
                onClick={handleOpenPortal}
                className="inline-flex h-9 items-center rounded-xl border border-white/15 bg-[#09090b] px-3.5 text-xs font-semibold text-white/85 transition hover:border-white/30 hover:text-white disabled:opacity-50"
              >
                {openingPortal ? "Opening..." : "Manage / Cancel Subscription"}
              </button>
            )}

            {!billing.isPro && (
              <Link
                href="/pricing"
                className="inline-flex h-9 items-center rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90"
              >
                Upgrade to Pro
              </Link>
            )}
          </div>
        )}
      </div>

      {checkoutSuccess && (
        <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
          {billing.isPro
            ? "Your StudyTracker Pro plan is now active. Thank you for supporting StudyTracker!"
            : "Checkout complete — waiting for Paddle webhook confirmation. Refresh in a few seconds if it has not updated yet."}
        </div>
      )}

      {/* Redeem Gift Code Box (Works on Web & Android APK) */}
      <form
        onSubmit={handleRedeemGiftCode}
        className="mt-4 rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5"
      >
        <p className="text-xs font-semibold text-white">
          🎁 Redeem a Free Pro Gift Code
        </p>
        <p className="mt-0.5 text-[11px] text-white/50">
          Got a promo or gift code from the StudyTracker team? Enter it below to
          unlock Pro immediately without a card.
        </p>
        <div className="mt-2.5 flex items-center gap-2">
          <input
            type="text"
            value={giftCodeInput}
            onChange={(e) =>
              setGiftCodeInput(e.target.value.toUpperCase().replace(/\s+/g, ""))
            }
            disabled={isRedeemingGift}
            placeholder="e.g. PRO-XXXX or VIPCODE"
            maxLength={32}
            className="h-9 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#111113] px-3 font-mono text-xs uppercase tracking-wider text-white outline-none focus:border-white/25 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={isRedeemingGift || !giftCodeInput.trim()}
            className="h-9 shrink-0 rounded-lg bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {isRedeemingGift ? "Redeeming..." : "Redeem"}
          </button>
        </div>
        {giftFeedback && (
          <p
            className={`mt-2 text-xs ${
              giftFeedback.ok ? "text-emerald-300" : "text-rose-300"
            }`}
          >
            {giftFeedback.text}
          </p>
        )}
      </form>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[0.06] pt-3 text-[11px] text-white/45">
        <Link href="/refund" className="hover:text-white">
          14-day Refund Policy
        </Link>
        <Link href="/terms" className="hover:text-white">
          Terms &amp; Conditions
        </Link>
        <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-white">
          Billing support: {SUPPORT_EMAIL}
        </a>
      </div>
    </section>
  );
}
