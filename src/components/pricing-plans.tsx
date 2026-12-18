"use client";

import { Capacitor } from "@capacitor/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import { IS_PLAY_STORE_BUILD } from "@/lib/app-version";
import {
  DEFAULT_BILLING_PROFILE,
  dispatchBillingUpdated,
  loadUserBillingProfile,
  type BillingProfile,
} from "@/lib/billing";
import { loadCachedCountryCode, normalizeCountryCode } from "@/lib/country-sync";
import { redeemGiftPromoCode } from "@/lib/promo-codes";
import {
  GOLDEN_TARGET_QUALIFIED_INVITES,
  countCompletedReferrals,
  dispatchReferralUpdated,
  hasUnlockedGoldenCoupon,
  loadReferralSummary,
} from "@/lib/referrals";
import { isMoroccoRegionalPricingCountry } from "@/lib/regional-pricing";
import {
  PADDLE_CLIENT_TOKEN,
  PADDLE_DISCOUNT_ID_1USD,
  PADDLE_DISCOUNT_ID_YEARLY_12USD,
  PADDLE_ENV,
  PADDLE_PRICE_LIFETIME,
  PADDLE_PRICE_MONTHLY,
  PADDLE_PRICE_MONTHLY_1USD,
  PADDLE_PRICE_YEARLY,
  PADDLE_PRICE_YEARLY_12USD,
  PRICING,
  PRO_DISCOUNT_CODE,
  PRO_YEARLY_DISCOUNT_CODE,
  SITE_URL,
  SUPPORT_EMAIL,
} from "@/lib/site-config";
import { supabase } from "@/lib/supabase";
import { trackFunnelEvent } from "@/lib/funnel-analytics";

interface PaddleCheckoutOptions {
  items: Array<{ priceId: string; quantity: number }>;
  customer?: { email?: string };
  customData?: Record<string, string>;
  discountCode?: string;
  discountId?: string;
  settings?: {
    displayMode?: "overlay" | "inline";
    theme?: "light" | "dark";
    successUrl?: string;
  };
}

interface PaddleInstance {
  Environment?: {
    set: (env: "sandbox" | "production") => void;
  };
  Initialize: (options: { token: string }) => void;
  Checkout: {
    open: (options: PaddleCheckoutOptions) => void;
  };
}

declare global {
  interface Window {
    Paddle?: PaddleInstance;
  }
}

let paddleScriptPromise: Promise<PaddleInstance> | null = null;
let paddleInitialized = false;

function loadPaddleSdk(): Promise<PaddleInstance> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Window unavailable"));
  }

  if (window.Paddle) {
    if (!paddleInitialized && PADDLE_CLIENT_TOKEN) {
      if (PADDLE_ENV === "sandbox") {
        window.Paddle.Environment?.set("sandbox");
      }
      window.Paddle.Initialize({ token: PADDLE_CLIENT_TOKEN });
      paddleInitialized = true;
    }
    return Promise.resolve(window.Paddle);
  }

  if (paddleScriptPromise) {
    return paddleScriptPromise;
  }

  paddleScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    script.async = true;
    script.onload = () => {
      if (!window.Paddle) {
        paddleScriptPromise = null;
        reject(new Error("Paddle SDK failed to attach"));
        return;
      }
      if (!paddleInitialized && PADDLE_CLIENT_TOKEN) {
        if (PADDLE_ENV === "sandbox") {
          window.Paddle.Environment?.set("sandbox");
        }
        window.Paddle.Initialize({ token: PADDLE_CLIENT_TOKEN });
        paddleInitialized = true;
      }
      resolve(window.Paddle);
    };
    script.onerror = () => {
      paddleScriptPromise = null;
      reject(new Error("Failed to load Paddle checkout script"));
    };
    document.head.appendChild(script);
  });

  return paddleScriptPromise;
}

async function verifyGoldenCouponEligibility(
  currentUserId: string | null,
  isAdmin: boolean,
  isMoroccoRegion = false
): Promise<{ allowed: boolean; completed: number; reason?: string }> {
  if (isMoroccoRegion) {
    return { allowed: true, completed: GOLDEN_TARGET_QUALIFIED_INVITES };
  }
  if (!currentUserId) {
    return {
      allowed: false,
      completed: 0,
      reason: "Sign in first to verify your Golden coupon eligibility.",
    };
  }
  if (isAdmin) {
    return { allowed: true, completed: GOLDEN_TARGET_QUALIFIED_INVITES };
  }

  const res = await loadReferralSummary();
  const completed = countCompletedReferrals(res.data);
  if (hasUnlockedGoldenCoupon(res.data)) {
    return { allowed: true, completed };
  }

  return {
    allowed: false,
    completed,
    reason: `This Golden coupon unlocks after ${GOLDEN_TARGET_QUALIFIED_INVITES} invited friends complete 5 study days & 10 hours (${completed}/${GOLDEN_TARGET_QUALIFIED_INVITES} completed). Track your progress on the Invite page.`,
  };
}

export default function PricingPlans({
  compact = false,
}: {
  compact?: boolean;
}) {
  const router = useRouter();
  const { toast } = useNotifications();
  const [billingCycle, setBillingCycle] = useState<
    "monthly" | "yearly" | "lifetime"
  >("monthly");
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [billingProfile, setBillingProfile] = useState<BillingProfile>(
    DEFAULT_BILLING_PROFILE
  );
  const [openingCheckout, setOpeningCheckout] = useState(false);
  const [checkoutNotice, setCheckoutNotice] = useState<string | null>(null);
  const [discountInput, setDiscountInput] = useState("");
  const [appliedDiscountCode, setAppliedDiscountCode] = useState<string | null>(
    null
  );
  const [discountMessage, setDiscountMessage] = useState("");
  const [discountError, setDiscountError] = useState(false);
  const [isRedeemingCode, setIsRedeemingCode] = useState(false);
  const [isMorocco, setIsMorocco] = useState(false);
  const [copiedMoroccoCode, setCopiedMoroccoCode] = useState(false);
  const [isPlayStoreNative, setIsPlayStoreNative] = useState(false);

  useEffect(() => {
    let mounted = true;

    const loadInitialPricingState = async () => {
      await Promise.resolve();
      if (!mounted) return;
      setIsPlayStoreNative(IS_PLAY_STORE_BUILD && Capacitor.isNativePlatform());
      let qCode = "";
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        qCode = (params.get("code") || params.get("gift") || "")
          .trim()
          .toUpperCase()
          .replace(/\s+/g, "");
        if (qCode) {
          setDiscountInput(qCode);
        }
      }

      const geoBase = Capacitor.isNativePlatform() ? SITE_URL : "";
      const detectGeoCountry = async (): Promise<string | null> => {
        try {
          const res = await fetch(`${geoBase}/api/geo`, { cache: "no-store" });
          if (!res.ok) return null;
          const json = (await res.json()) as { countryCode?: string | null };
          return normalizeCountryCode(json.countryCode ?? null);
        } catch {
          return null;
        }
      };

      try {
        const [geoCountry, authRes] = await Promise.all([
          detectGeoCountry(),
          supabase.auth.getUser(),
        ]);
        if (!mounted) return;
        const signedInUser = authRes.data.user;
        let isUserAdmin = false;
        let resolvedCountry = geoCountry;

        if (signedInUser) {
          setUserId(signedInUser.id);
          setUserEmail(signedInUser.email ?? null);
          trackFunnelEvent(signedInUser.id, "pricing_viewed", { compact });
          const profile = await loadUserBillingProfile(signedInUser.id);
          if (!mounted) return;
          setBillingProfile(profile);
          isUserAdmin = profile.isAdmin;

          if (!resolvedCountry) {
            resolvedCountry = loadCachedCountryCode(signedInUser.id);
            if (!resolvedCountry) {
              const { data: countryRow } = await supabase
                .from("profiles")
                .select("country_code")
                .eq("user_id", signedInUser.id)
                .maybeSingle();
              if (!mounted) return;
              resolvedCountry = normalizeCountryCode(
                (countryRow as { country_code?: string | null } | null)
                  ?.country_code ?? null
              );
            }
          }
        }

        const moroccoDetected = isMoroccoRegionalPricingCountry(resolvedCountry);
        setIsMorocco(moroccoDetected);

        if (
          qCode &&
          (qCode === PRO_DISCOUNT_CODE || qCode === PRO_YEARLY_DISCOUNT_CODE)
        ) {
          const eligibility = await verifyGoldenCouponEligibility(
            signedInUser?.id ?? null,
            isUserAdmin,
            moroccoDetected
          );
          if (!mounted) return;
          if (eligibility.allowed) {
            if (qCode === PRO_YEARLY_DISCOUNT_CODE) {
              setBillingCycle("yearly");
            }
            setAppliedDiscountCode(qCode);
            setDiscountError(false);
            setDiscountMessage(
              `Code ${qCode} applied! Pro is ${PRICING.pro.discountedMonthlyPriceLabel}/mo or ${PRICING.pro.discountedYearlyPriceLabel}/yr.`
            );
          } else {
            setAppliedDiscountCode(null);
            setDiscountError(true);
            setDiscountMessage(
              eligibility.reason ||
                "You have not unlocked this Golden coupon yet."
            );
          }
        } else if (moroccoDetected && !qCode) {
          setDiscountInput(PRO_DISCOUNT_CODE);
          setAppliedDiscountCode(PRO_DISCOUNT_CODE);
          setDiscountError(false);
          setDiscountMessage(
            `🇲🇦 Morocco pricing applied! Pro is ${PRICING.pro.discountedMonthlyPriceLabel}/mo or ${PRICING.pro.discountedYearlyPriceLabel}/yr with code ${PRO_DISCOUNT_CODE}.`
          );
        }
      } catch {
        // Ignore auth check errors on public pricing view
      }
    };

    void loadInitialPricingState();
    return () => {
      mounted = false;
    };
  }, [compact]);

  const isDiscountApplied =
    appliedDiscountCode !== null && billingCycle !== "lifetime";
  const effectivePaddleDiscountCode = isDiscountApplied
    ? billingCycle === "yearly"
      ? PRO_YEARLY_DISCOUNT_CODE
      : PRO_DISCOUNT_CODE
    : null;
  const activeDiscountedPriceId =
    billingCycle === "monthly"
      ? PADDLE_PRICE_MONTHLY_1USD
      : billingCycle === "yearly"
        ? PADDLE_PRICE_YEARLY_12USD
        : "";
  const selectedPriceId =
    billingCycle === "lifetime"
      ? PADDLE_PRICE_LIFETIME
      : isDiscountApplied && activeDiscountedPriceId
        ? activeDiscountedPriceId
        : billingCycle === "monthly"
          ? PADDLE_PRICE_MONTHLY
          : PADDLE_PRICE_YEARLY;
  const isPaddleReady = Boolean(PADDLE_CLIENT_TOKEN && selectedPriceId);

  const handleApplyDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isRedeemingCode) return;
    const cleaned = discountInput.trim().toUpperCase().replace(/\s+/g, "");
    if (!cleaned) {
      setDiscountError(true);
      setDiscountMessage("Enter a discount or gift code.");
      return;
    }

    if (cleaned === PRO_DISCOUNT_CODE || cleaned === PRO_YEARLY_DISCOUNT_CODE) {
      setIsRedeemingCode(true);
      setDiscountError(false);
      setDiscountMessage("");
      const eligibility = await verifyGoldenCouponEligibility(
        userId,
        billingProfile.isAdmin,
        isMorocco
      );
      setIsRedeemingCode(false);

      if (!eligibility.allowed) {
        setDiscountError(true);
        setDiscountMessage(
          eligibility.reason || "You have not unlocked this Golden coupon yet."
        );
        return;
      }

      const nextCycle =
        cleaned === PRO_YEARLY_DISCOUNT_CODE
          ? "yearly"
          : billingCycle === "lifetime"
            ? "monthly"
            : billingCycle;
      if (nextCycle !== billingCycle) {
        setBillingCycle(nextCycle);
      }

      setAppliedDiscountCode(cleaned);
      setDiscountError(false);
      setDiscountMessage(
        `Code ${cleaned} applied! Pro is ${PRICING.pro.discountedMonthlyPriceLabel}/mo or ${PRICING.pro.discountedYearlyPriceLabel}/yr.`
      );
      toast.success(
        `Discount ${cleaned} applied!`,
        nextCycle === "monthly"
          ? `Pro price dropped from ${PRICING.pro.monthlyPriceLabel} to ${PRICING.pro.discountedMonthlyPriceLabel}/mo.`
          : `Pro price dropped from ${PRICING.pro.yearlyPriceLabel} to ${PRICING.pro.discountedYearlyPriceLabel}/yr.`
      );
      return;
    }

    if (!userId) {
      setDiscountError(true);
      setDiscountMessage(
        "Sign in first to redeem a free Pro gift code, then click Apply."
      );
      return;
    }

    setIsRedeemingCode(true);
    setDiscountError(false);
    setDiscountMessage("");
    const res = await redeemGiftPromoCode(cleaned);
    setIsRedeemingCode(false);

    if (!res.ok) {
      setDiscountError(true);
      setDiscountMessage(
        res.error || "Invalid discount or gift code. Check the code and try again."
      );
      return;
    }

    const updatedProfile = await loadUserBillingProfile(userId);
    setBillingProfile(updatedProfile);
    dispatchBillingUpdated();
    dispatchReferralUpdated();
    setDiscountInput("");
    setDiscountError(false);

    const rewardLabel = res.isLifetime
      ? "Lifetime VIP Pro unlocked!"
      : `${res.durationDays ?? 30} days of free StudyTracker Pro unlocked!`;
    setDiscountMessage(`🎉 Gift code ${cleaned} redeemed — ${rewardLabel}`);
    toast.achievement("🎁 StudyTracker Pro Unlocked!", rewardLabel);
  };

  const handleRemoveDiscount = () => {
    setAppliedDiscountCode(null);
    setDiscountInput("");
    setDiscountError(false);
    setDiscountMessage("");
  };

  const handleCopyMoroccoCode = async () => {
    try {
      await navigator.clipboard.writeText(PRO_DISCOUNT_CODE);
      setCopiedMoroccoCode(true);
      toast.success(
        `Copied ${PRO_DISCOUNT_CODE}!`,
        `Pro is ${PRICING.pro.discountedMonthlyPriceLabel}/mo or ${PRICING.pro.discountedYearlyPriceLabel}/yr.`
      );
      window.setTimeout(() => setCopiedMoroccoCode(false), 2000);
    } catch {
      toast.info("Morocco coupon code", `Use code ${PRO_DISCOUNT_CODE} below.`);
    }
  };

  const handleApplyMoroccoCoupon = () => {
    const nextCycle = billingCycle === "lifetime" ? "monthly" : billingCycle;
    if (nextCycle !== billingCycle) {
      setBillingCycle(nextCycle);
    }
    setDiscountInput(PRO_DISCOUNT_CODE);
    setAppliedDiscountCode(PRO_DISCOUNT_CODE);
    setDiscountError(false);
    setDiscountMessage(
      `🇲🇦 Morocco pricing applied! Pro is ${PRICING.pro.discountedMonthlyPriceLabel}/mo or ${PRICING.pro.discountedYearlyPriceLabel}/yr with code ${PRO_DISCOUNT_CODE}.`
    );
  };

  const handleProClick = async () => {
    setCheckoutNotice(null);

    if (!isPaddleReady) {
      if (!userId) {
        router.push(`/register?plan=pro-${billingCycle}`);
        return;
      }
      const discountedLabel =
        billingCycle === "monthly"
          ? `${PRICING.pro.discountedMonthlyPriceLabel}/mo`
          : billingCycle === "yearly"
            ? `${PRICING.pro.discountedYearlyPriceLabel}/yr`
            : `${PRICING.pro.lifetimePriceLabel} once`;
      const priceNote = effectivePaddleDiscountCode
        ? ` (Discount code ${effectivePaddleDiscountCode} applied for ${discountedLabel})`
        : "";
      const message = `StudyTracker Pro checkout is activating soon${priceNote}. Need early access? Email ${SUPPORT_EMAIL}.`;
      setCheckoutNotice(message);
      toast.info("Pro checkout activating soon", `Questions? Email ${SUPPORT_EMAIL}`);
      return;
    }

    setOpeningCheckout(true);
    try {
      const paddle = await loadPaddleSdk();
      const customData: Record<string, string> = {};
      if (userId) customData.userId = userId;
      if (isMorocco) customData.region = "MA";
      if (billingCycle === "lifetime") {
        customData.planCycle = "lifetime";
      }
      if (effectivePaddleDiscountCode) {
        customData.discountCode = effectivePaddleDiscountCode;
      }

      const checkoutOptions: PaddleCheckoutOptions = {
        items: [{ priceId: selectedPriceId, quantity: 1 }],
        customer: userEmail ? { email: userEmail } : undefined,
        customData: Object.keys(customData).length > 0 ? customData : undefined,
        settings: {
          displayMode: "overlay",
          theme: "dark",
          successUrl: `${window.location.origin}/settings?checkout=success`,
        },
      };

      if (isDiscountApplied && !activeDiscountedPriceId) {
        const discountIdForCycle =
          billingCycle === "yearly"
            ? PADDLE_DISCOUNT_ID_YEARLY_12USD
            : PADDLE_DISCOUNT_ID_1USD;
        if (discountIdForCycle) {
          checkoutOptions.discountId = discountIdForCycle;
        } else if (effectivePaddleDiscountCode) {
          checkoutOptions.discountCode = effectivePaddleDiscountCode;
        }
      }

      paddle.Checkout.open(checkoutOptions);
    } catch {
      toast.error(
        "Unable to open checkout",
        `Please try again or contact ${SUPPORT_EMAIL}.`
      );
    } finally {
      setOpeningCheckout(false);
    }
  };

  return (
    <div className="w-full">
      {/* Billing interval toggle */}
      <div className="flex flex-col items-center justify-center gap-2">
        <div
          role="group"
          aria-label="Billing interval"
          className="inline-flex items-center rounded-full border border-white/[0.1] bg-[#111113] p-1"
        >
          <button
            type="button"
            aria-pressed={billingCycle === "monthly"}
            onClick={() => setBillingCycle("monthly")}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition sm:text-sm ${
              billingCycle === "monthly"
                ? "bg-white text-black shadow-sm"
                : "text-white/65 hover:text-white"
            }`}
          >
            Monthly
          </button>

          <button
            type="button"
            aria-pressed={billingCycle === "yearly"}
            onClick={() => setBillingCycle("yearly")}
            className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition sm:text-sm ${
              billingCycle === "yearly"
                ? "bg-white text-black shadow-sm"
                : "text-white/65 hover:text-white"
            }`}
          >
            <span>Yearly</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                billingCycle === "yearly"
                  ? "bg-emerald-500/20 text-emerald-800"
                  : "bg-emerald-500/15 text-emerald-300"
              }`}
            >
              Save {PRICING.pro.yearlySavingsPercent}%
            </span>
          </button>

          <button
            type="button"
            aria-pressed={billingCycle === "lifetime"}
            onClick={() => setBillingCycle("lifetime")}
            className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-semibold transition sm:text-sm ${
              billingCycle === "lifetime"
                ? "bg-white text-black shadow-sm"
                : "text-white/65 hover:text-white"
            }`}
          >
            <span>Lifetime</span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                billingCycle === "lifetime"
                  ? "bg-amber-500/20 text-amber-900"
                  : "bg-amber-500/15 text-amber-300"
              }`}
            >
              Pay once
            </span>
          </button>
        </div>
      </div>

      {/* Morocco Regional Coupon Banner */}
      {isMorocco && (
        <div className="mx-auto mt-5 flex max-w-4xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/35 bg-gradient-to-r from-amber-500/15 via-emerald-500/10 to-[#111113] px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                🇲🇦 Morocco Pricing Active
              </span>
              <span className="text-xs font-semibold text-white sm:text-sm">
                StudyTracker Pro is {PRICING.pro.discountedMonthlyPriceLabel}/month or{" "}
                {PRICING.pro.discountedYearlyPriceLabel}/year in Morocco
              </span>
            </div>
            <p className="mt-1 text-[11px] text-white/65">
              Use coupon code{" "}
              <span className="rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 font-mono font-bold text-amber-200">
                {PRO_DISCOUNT_CODE}
              </span>{" "}
              for {PRICING.pro.discountedMonthlyPriceLabel}/mo monthly or{" "}
              {PRICING.pro.discountedYearlyPriceLabel}/yr annual checkout.
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyMoroccoCode()}
              className="h-8 rounded-lg border border-amber-400/35 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
            >
              {copiedMoroccoCode ? "Copied ✓" : `Copy ${PRO_DISCOUNT_CODE}`}
            </button>
            {appliedDiscountCode ? (
              <span className="inline-flex h-8 items-center rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200">
                Applied ✓
              </span>
            ) : (
              <button
                type="button"
                onClick={handleApplyMoroccoCoupon}
                className="h-8 rounded-lg bg-amber-300 px-3 text-xs font-bold text-black transition hover:bg-amber-200"
              >
                Apply {PRO_DISCOUNT_CODE}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Pricing cards */}
      <div
        className={`mx-auto mt-6 grid max-w-4xl gap-4 sm:grid-cols-2 ${
          compact ? "" : "sm:gap-6"
        }`}
      >
        {/* Free Tier */}
        <article className="flex flex-col rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-7">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-bold tracking-tight text-white">
              {PRICING.free.name}
            </h3>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-white/65">
              {PRICING.free.badge}
            </span>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-white/60 sm:text-sm">
            {PRICING.free.description}
          </p>

          <div className="mt-5 flex items-baseline gap-1.5">
            <span className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
              {PRICING.free.priceLabel}
            </span>
            <span className="text-xs text-white/50 sm:text-sm">
              / {PRICING.free.cadenceLabel}
            </span>
          </div>

          <ul className="mt-6 flex-1 space-y-2.5 text-xs text-white/75 sm:text-sm">
            {PRICING.free.features.map((feature) => (
              <li key={feature} className="flex items-start gap-2.5">
                <span className="mt-0.5 text-emerald-400" aria-hidden="true">
                  &#10003;
                </span>
                <span>{feature}</span>
              </li>
            ))}
          </ul>

          <Link
            href={userId ? "/dashboard" : "/register"}
            className="mt-7 flex h-11 w-full items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-5 text-sm font-semibold text-white transition hover:bg-white/[0.08]"
          >
            {userId ? "Go to Dashboard" : "Get Started Free"}
          </Link>
        </article>

        {/* Pro Tier */}
        <article className="flex flex-col rounded-2xl border border-emerald-500/35 bg-[#111113] p-5 shadow-[0_0_40px_-18px_rgba(16,185,129,0.35)] sm:p-7">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-bold tracking-tight text-white">
              {PRICING.pro.name}
            </h3>
            <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              {PRICING.pro.badge}
            </span>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-white/60 sm:text-sm">
            {PRICING.pro.description}
          </p>

          <div className="mt-5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
            {isDiscountApplied && (
              <span className="text-xl font-semibold text-white/35 line-through sm:text-2xl">
                {billingCycle === "monthly"
                  ? PRICING.pro.monthlyPriceLabel
                  : PRICING.pro.yearlyPriceLabel}
              </span>
            )}
            <span
              className={`text-3xl font-bold tracking-tight sm:text-4xl ${
                isDiscountApplied ? "text-emerald-300" : "text-white"
              }`}
            >
              {billingCycle === "lifetime"
                ? PRICING.pro.lifetimePriceLabel
                : billingCycle === "monthly"
                  ? isDiscountApplied
                    ? PRICING.pro.discountedMonthlyPriceLabel
                    : PRICING.pro.monthlyPriceLabel
                  : isDiscountApplied
                    ? PRICING.pro.discountedYearlyPriceLabel
                    : PRICING.pro.yearlyPriceLabel}
            </span>
            <span className="text-xs text-white/50 sm:text-sm">
              /{" "}
              {billingCycle === "lifetime"
                ? "one-time"
                : billingCycle === "monthly"
                  ? "month"
                  : "year"}
            </span>
            {effectivePaddleDiscountCode && (
              <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                Code {effectivePaddleDiscountCode} applied &middot;{" "}
                {billingCycle === "monthly" ? "Save $2/mo" : "Save $18/yr"}
              </span>
            )}
            {billingCycle === "yearly" && (
              <span className="text-xs font-medium text-emerald-300">
                ($
                {isDiscountApplied
                  ? PRICING.pro.discountedYearlyMonthlyEquivalent
                  : PRICING.pro.yearlyMonthlyEquivalent}
                /mo billed annually)
              </span>
            )}
            {billingCycle === "lifetime" && (
              <span className="text-xs font-medium text-amber-300">
                Pay once &middot; StudyTracker Pro forever &middot; No recurring bills
              </span>
            )}
          </div>

          <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300/90">
            <span>🎁</span>
            <span>Includes 1-Month Free Trial &middot; No card required</span>
          </p>

          <ul className="mt-5 flex-1 space-y-2.5 text-xs text-white/80 sm:text-sm">
            {PRICING.pro.features.map((feature) => (
              <li key={feature} className="flex items-start gap-2.5">
                <span className="mt-0.5 text-emerald-400" aria-hidden="true">
                  &#10003;
                </span>
                <span>{feature}</span>
              </li>
            ))}
          </ul>

          {/* Discount / Free Gift Code Box */}
          <form
            onSubmit={handleApplyDiscount}
            className="mt-5 rounded-xl border border-white/[0.08] bg-[#09090b] p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="pro-discount-code"
                className="text-[11px] font-medium text-white/65"
              >
                Have a discount or gift code?
              </label>
              {appliedDiscountCode && (
                <button
                  type="button"
                  onClick={handleRemoveDiscount}
                  className="text-[11px] font-medium text-white/55 underline hover:text-white"
                >
                  Remove
                </button>
              )}
            </div>

            <div className="mt-1.5 flex items-center gap-2">
              <input
                id="pro-discount-code"
                type="text"
                value={discountInput}
                onChange={(e) =>
                  setDiscountInput(e.target.value.toUpperCase().replace(/\s+/g, ""))
                }
                disabled={Boolean(appliedDiscountCode) || isRedeemingCode}
                placeholder="Enter discount or gift code"
                maxLength={32}
                className="h-9 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#111113] px-3 font-mono text-xs uppercase tracking-wider text-white outline-none focus:border-white/25 disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={Boolean(appliedDiscountCode) || isRedeemingCode}
                className="h-9 shrink-0 rounded-lg border border-white/15 bg-white/[0.06] px-3 text-xs font-semibold text-white transition hover:border-white/30 hover:bg-white/[0.1] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isRedeemingCode
                  ? "Checking..."
                  : appliedDiscountCode
                    ? "Applied ✓"
                    : "Apply"}
              </button>
            </div>

            {discountMessage && (
              <p
                className={`mt-1.5 text-[11px] ${
                  discountError ? "text-rose-300" : "text-emerald-300"
                }`}
              >
                {discountMessage}{" "}
                {discountError && !userId && (
                  <Link href="/login" className="font-semibold underline">
                    Sign in &rarr;
                  </Link>
                )}
              </p>
            )}
          </form>

          {isPlayStoreNative ? (
            <div className="mt-4 space-y-2.5">
              {billingProfile.isPro ? (
                <div className="flex h-11 w-full items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-5 text-sm font-semibold text-emerald-200">
                  StudyTracker Pro Active ✓
                </div>
              ) : (
                <Link
                  href="/invite"
                  className="flex h-11 w-full items-center justify-center rounded-xl bg-white px-5 text-sm font-semibold text-black transition hover:bg-white/90"
                >
                  Unlock Free Pro Month &amp; Rewards &rarr;
                </Link>
              )}
              <p className="text-center text-[11px] leading-relaxed text-white/55">
                Your StudyTracker Pro membership and free rewards sync
                automatically to your account across devices.
              </p>
            </div>
          ) : (
            <button
              type="button"
              disabled={openingCheckout}
              onClick={handleProClick}
              className="mt-4 flex h-11 w-full items-center justify-center rounded-xl bg-white px-5 text-sm font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {openingCheckout
                ? "Opening Checkout..."
                : billingCycle === "lifetime"
                  ? `Upgrade to Pro — ${PRICING.pro.lifetimePriceLabel} lifetime`
                  : billingCycle === "monthly"
                    ? isDiscountApplied
                      ? `Upgrade to Pro — ${PRICING.pro.discountedMonthlyPriceLabel}/mo`
                      : `Upgrade to Pro — ${PRICING.pro.monthlyPriceLabel}/mo`
                    : isDiscountApplied
                      ? `Upgrade to Pro — ${PRICING.pro.discountedYearlyPriceLabel}/yr`
                      : `Upgrade to Pro — ${PRICING.pro.yearlyPriceLabel}/yr`}
            </button>
          )}

          {userId && !billingProfile.freeTrialClaimed && !billingProfile.isPro && (
            <Link
              href="/dashboard#free-trial"
              className="mt-2.5 flex h-10 w-full items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/20"
            >
              Activate 1-Month Free Trial on Dashboard (No Card) &rarr;
            </Link>
          )}

          {checkoutNotice && (
            <p className="mt-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-center text-xs text-emerald-200">
              {checkoutNotice}
            </p>
          )}
        </article>
      </div>

      {/* Billing & refund clarity line */}
      {!isPlayStoreNative && (
        <p className="mt-5 text-center text-xs text-white/50">
          Cancel anytime. Covered by our{" "}
          <Link href="/refund" className="text-white/75 underline hover:text-white">
            14-day Refund Policy
          </Link>
          . Secure checkout powered by Paddle &middot;{" "}
          <Link href="/terms" className="text-white/75 underline hover:text-white">
            Terms &amp; Conditions
          </Link>
          .
        </p>
      )}
    </div>
  );
}
