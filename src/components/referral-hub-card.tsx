"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import {
  REFERRAL_REQUIRED_DAYS,
  REFERRAL_REQUIRED_MINUTES,
  REFERRAL_UPDATED_EVENT,
  buildInviteUrl,
  clearPendingReferralCode,
  dispatchReferralUpdated,
  formatStudyHoursProgress,
  loadReferralSummary,
  normalizeReferralCode,
  redeemReferralCode,
  type ReferralRecord,
  type ReferralSummary,
} from "@/lib/referrals";

function formatShortDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatRemainingWindow(
  endsAtIso: string | null,
  referenceNowMs: number
): string | null {
  if (!endsAtIso) return null;
  const diffMs = new Date(endsAtIso).getTime() - referenceNowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) return null;
  const totalMinutes = Math.ceil(diffMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h`;
  return `${minutes}m`;
}

function ProgressBars({
  activeDays,
  totalMinutes,
}: {
  activeDays: number;
  totalMinutes: number;
}) {
  const clampedDays = Math.min(
    REFERRAL_REQUIRED_DAYS,
    Math.max(0, activeDays)
  );
  const clampedMinutes = Math.min(
    REFERRAL_REQUIRED_MINUTES,
    Math.max(0, totalMinutes)
  );
  const dayPct = Math.round((clampedDays / REFERRAL_REQUIRED_DAYS) * 100);
  const minPct = Math.round(
    (clampedMinutes / REFERRAL_REQUIRED_MINUTES) * 100
  );
  const hoursLabel = formatStudyHoursProgress(totalMinutes);

  return (
    <div className="mt-2.5 space-y-2">
      <div>
        <div className="flex items-center justify-between text-[11px] text-white/60">
          <span>Active study days</span>
          <span className="font-mono text-white/85">
            {clampedDays}/{REFERRAL_REQUIRED_DAYS} days
          </span>
        </div>
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-emerald-400 transition-all"
            style={{ width: `${dayPct}%` }}
          />
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between text-[11px] text-white/60">
          <span>Tracked study time</span>
          <span className="font-mono text-white/85">{hoursLabel}/10 hrs</span>
        </div>
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-sky-400 transition-all"
            style={{ width: `${minPct}%` }}
          />
        </div>
      </div>
    </div>
  );
}

function sortPendingReferrals(rows: ReferralRecord[]): ReferralRecord[] {
  return [...rows].sort((a, b) => {
    const scoreA =
      a.total_study_minutes / REFERRAL_REQUIRED_MINUTES +
      a.active_days_count / REFERRAL_REQUIRED_DAYS;
    const scoreB =
      b.total_study_minutes / REFERRAL_REQUIRED_MINUTES +
      b.active_days_count / REFERRAL_REQUIRED_DAYS;
    return scoreB - scoreA;
  });
}

export default function ReferralHubCard({
  userId,
  id,
  compact = false,
}: {
  userId: string | null;
  id?: string;
  compact?: boolean;
}) {
  const { toast } = useNotifications();
  const [summary, setSummary] = useState<ReferralSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [copiedTarget, setCopiedTarget] = useState<"code" | "link" | null>(
    null
  );
  const [redeemInput, setRedeemInput] = useState("");
  const [isRedeeming, setIsRedeeming] = useState(false);
  const [redeemMessage, setRedeemMessage] = useState("");
  const [redeemError, setRedeemError] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const fetchSummary = useCallback(async () => {
    if (!userId) return;
    const res = await loadReferralSummary();
    setNowMs(Date.now());
    if (res.data) {
      setSummary(res.data);
      setSchemaMissing(false);
      setLoadError("");
    } else {
      setSchemaMissing(Boolean(res.schemaMissing));
      setLoadError(res.error || "");
    }
    setIsLoading(false);
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let active = true;

    const init = async () => {
      await Promise.resolve();
      if (!active) return;
      await fetchSummary();
    };

    const handleUpdated = () => {
      void fetchSummary();
    };

    window.addEventListener(REFERRAL_UPDATED_EVENT, handleUpdated);
    void init();

    return () => {
      active = false;
      window.removeEventListener(REFERRAL_UPDATED_EVENT, handleUpdated);
    };
  }, [userId, fetchSummary]);

  const handleCopy = async (target: "code" | "link", value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedTarget(target);
      toast.success(
        target === "code" ? "Referral code copied!" : "Invite link copied!",
        value
      );
      window.setTimeout(() => {
        setCopiedTarget((prev) => (prev === target ? null : prev));
      }, 2000);
    } catch {
      toast.error("Copy failed", "Select the text and copy manually.");
    }
  };

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isRedeeming) return;

    const cleaned = normalizeReferralCode(redeemInput);
    if (!cleaned) {
      setRedeemError(true);
      setRedeemMessage("Enter your friend's referral code.");
      return;
    }

    setIsRedeeming(true);
    setRedeemError(false);
    setRedeemMessage("Applying referral code...");

    const res = await redeemReferralCode(cleaned);
    setIsRedeeming(false);

    if (!res.ok) {
      setRedeemError(true);
      setRedeemMessage(res.error || "Could not apply referral code.");
      return;
    }

    clearPendingReferralCode();
    setRedeemInput("");
    setRedeemError(false);
    setRedeemMessage(
      res.referrerUsername
        ? `Linked with @${res.referrerUsername}! Study 5 distinct days and 10 total hours to unlock +1 month Pro.`
        : "Referral code linked! Study 5 distinct days and 10 total hours to unlock +1 month Pro."
    );
    toast.success("Referral code applied!", "Progress tracking has started.");
    dispatchReferralUpdated();
    await fetchSummary();
  };

  if (!userId) return null;

  const inviteUrl = summary ? buildInviteUrl(summary.referral_code) : "";
  const monthsUnlocked = summary
    ? (summary.invitee_reward_claimed ? 1 : 0) +
      (summary.referrer_reward_claimed ? 1 : 0)
    : 0;
  const hasActiveReferralPro = Boolean(
    summary?.premium_expires_at &&
      new Date(summary.premium_expires_at).getTime() > nowMs
  );
  const formattedExpiry = formatShortDate(summary?.premium_expires_at ?? null);

  const pendingInvited = summary
    ? sortPendingReferrals(
        summary.referrer_referrals.filter((r) => r.status === "pending")
      )
    : [];
  const primaryPendingInvited = pendingInvited[0] ?? null;
  const rewardedInvite = summary
    ? summary.referrer_referrals.find((r) => r.referrer_reward_granted) ??
      summary.referrer_referrals.find((r) => r.status === "completed") ??
      null
    : null;

  const remainingWindow = formatRemainingWindow(
    summary?.redeem_window_ends_at ?? null,
    nowMs
  );

  const inviteeStatusLabel = summary?.invitee_reward_claimed
    ? "Claimed (+1 Mo)"
    : summary?.invitee_referral
      ? `In Progress (${Math.min(summary.invitee_referral.active_days_count, REFERRAL_REQUIRED_DAYS)}/${REFERRAL_REQUIRED_DAYS} days, ${formatStudyHoursProgress(summary.invitee_referral.total_study_minutes)}/10 hrs)`
      : "Locked";

  const referrerStatusLabel = summary?.referrer_reward_claimed
    ? "Claimed (+1 Mo)"
    : primaryPendingInvited
      ? `In Progress (${Math.min(primaryPendingInvited.active_days_count, REFERRAL_REQUIRED_DAYS)}/${REFERRAL_REQUIRED_DAYS} days, ${formatStudyHoursProgress(primaryPendingInvited.total_study_minutes)}/10 hrs)`
      : "Available";

  return (
    <section
      id={id}
      className={`${compact ? "mt-6 sm:mt-8" : "mt-4"} rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold">
              Refer a Friend &middot; Earn Free Pro
            </h2>
            {!isLoading && !schemaMissing && summary && (
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  monthsUnlocked > 0
                    ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                    : "border-white/15 bg-white/[0.04] text-white/75"
                }`}
              >
                {monthsUnlocked}/2 Months Unlocked
              </span>
            )}
          </div>

          <p className="mt-1 text-xs leading-relaxed text-white/55">
            Earn up to <span className="text-white/85">2 free months</span> of
            StudyTracker Pro across two independent slots: 1 month when you join
            via a friend and 1 month when an invited friend qualifies (5 study
            days + 10 hrs tracked).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isLoading && summary && hasActiveReferralPro && formattedExpiry && (
            <span className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-medium text-emerald-300">
              Free Pro active until {formattedExpiry}
            </span>
          )}
          {compact && (
            <Link
              href="/settings#referrals"
              className="inline-flex h-8 items-center rounded-xl border border-white/15 bg-[#09090b] px-3 text-xs font-medium text-white/80 transition hover:border-white/30 hover:text-white"
            >
              Manage in Settings &rarr;
            </Link>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="h-28 animate-pulse rounded-xl border border-white/[0.06] bg-[#09090b]" />
          <div className="h-28 animate-pulse rounded-xl border border-white/[0.06] bg-[#09090b]" />
        </div>
      ) : schemaMissing ? (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-100">
          <p className="font-semibold text-amber-200">
            Referral database migration pending
          </p>
          <p className="mt-1 text-amber-100/80">
            Run{" "}
            <code className="font-mono text-[11px]">
              supabase/migrations/20261201_referral_rewards.sql
            </code>{" "}
            in the Supabase SQL Editor to activate referral codes and reward
            tracking.
          </p>
        </div>
      ) : !summary ? (
        <p className="mt-4 text-xs text-white/55">
          {loadError || "Unable to load referral information right now."}
        </p>
      ) : (
        <>
          {/* 2-MONTH PROGRESS BAR SUMMARY */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div
              className={`h-2 rounded-full transition-colors ${
                summary.invitee_reward_claimed
                  ? "bg-emerald-400"
                  : summary.invitee_referral
                    ? "bg-amber-400/70"
                    : "bg-white/10"
              }`}
            />
            <div
              className={`h-2 rounded-full transition-colors ${
                summary.referrer_reward_claimed
                  ? "bg-emerald-400"
                  : primaryPendingInvited
                    ? "bg-amber-400/70"
                    : "bg-white/10"
              }`}
            />
          </div>

          {/* TWO INDEPENDENT REWARD SLOTS */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {/* SLOT 1: INVITEE */}
            <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">
                  Joined via Friend
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    summary.invitee_reward_claimed
                      ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                      : summary.invitee_referral
                        ? "border-amber-500/35 bg-amber-500/15 text-amber-200"
                        : "border-white/15 bg-white/[0.04] text-white/60"
                  }`}
                >
                  {inviteeStatusLabel}
                </span>
              </div>

              {summary.invitee_reward_claimed ? (
                <p className="mt-2 text-xs leading-relaxed text-white/60">
                  Unlocked 30 days of StudyTracker Pro
                  {summary.invitee_referral?.partner_username
                    ? ` via @${summary.invitee_referral.partner_username}`
                    : ""}
                  {summary.invitee_referral?.completed_at
                    ? ` on ${formatShortDate(summary.invitee_referral.completed_at)}`
                    : ""}
                  .
                </p>
              ) : summary.invitee_referral ? (
                <>
                  <p className="mt-1.5 text-xs text-white/55">
                    Linked to{" "}
                    <span className="font-medium text-white/85">
                      {summary.invitee_referral.partner_username
                        ? `@${summary.invitee_referral.partner_username}`
                        : "your friend"}
                    </span>
                    . Finish both goals to unlock +1 month Pro:
                  </p>
                  <ProgressBars
                    activeDays={summary.invitee_referral.active_days_count}
                    totalMinutes={summary.invitee_referral.total_study_minutes}
                  />
                  <p className="mt-2 text-[10px] text-white/40">
                    Sessions of 1+ min count toward active days.
                  </p>
                </>
              ) : (
                <p className="mt-2 text-xs leading-relaxed text-white/50">
                  Join via a friend&apos;s invite link or redeem their code
                  within 24 hours of signup, then study 5 days &amp; 10 hrs to
                  earn +1 month free Pro.
                </p>
              )}
            </div>

            {/* SLOT 2: REFERRER */}
            <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">
                  Invited a Friend
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    summary.referrer_reward_claimed
                      ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                      : primaryPendingInvited
                        ? "border-amber-500/35 bg-amber-500/15 text-amber-200"
                        : "border-white/15 bg-white/[0.04] text-white/75"
                  }`}
                >
                  {referrerStatusLabel}
                </span>
              </div>

              {summary.referrer_reward_claimed ? (
                <div className="mt-2 space-y-1.5">
                  <p className="text-xs leading-relaxed text-white/60">
                    Unlocked 30 days of StudyTracker Pro
                    {rewardedInvite?.partner_username
                      ? ` when @${rewardedInvite.partner_username} qualified`
                      : ""}
                    .
                  </p>
                  <p className="text-[11px] text-white/45">
                    Referrer slot used (1/1). Friends who join your link still
                    earn their own 1-month Invitee reward!
                  </p>
                </div>
              ) : primaryPendingInvited ? (
                <>
                  <p className="mt-1.5 text-xs text-white/55">
                    Tracking{" "}
                    <span className="font-medium text-white/85">
                      {primaryPendingInvited.partner_username
                        ? `@${primaryPendingInvited.partner_username}`
                        : "your invited friend"}
                    </span>
                    {pendingInvited.length > 1
                      ? ` (+${pendingInvited.length - 1} more in progress)`
                      : ""}
                    :
                  </p>
                  <ProgressBars
                    activeDays={primaryPendingInvited.active_days_count}
                    totalMinutes={primaryPendingInvited.total_study_minutes}
                  />
                </>
              ) : (
                <p className="mt-2 text-xs leading-relaxed text-white/50">
                  Share your link below. Once an invited friend logs 5 study
                  days &amp; 10 hours, both of you unlock +1 month free Pro.
                </p>
              )}
            </div>
          </div>

          {/* REFERRAL CODE & INVITE LINK COPY BOX */}
          <div className="mt-4 grid gap-3 rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5 sm:grid-cols-2">
            <div>
              <p className="text-[11px] text-white/50">Your referral code</p>
              <div className="mt-1.5 flex items-center gap-2">
                <code className="flex h-9 flex-1 items-center rounded-lg border border-white/10 bg-[#111113] px-3 font-mono text-xs font-bold tracking-wider text-emerald-300 sm:text-sm">
                  {summary.referral_code}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy("code", summary.referral_code)}
                  className="h-9 shrink-0 rounded-lg border border-white/15 bg-[#111113] px-3 text-xs font-medium text-white/85 transition hover:border-white/30 hover:text-white"
                >
                  {copiedTarget === "code" ? "Copied ✓" : "Copy"}
                </button>
              </div>
            </div>

            <div>
              <p className="text-[11px] text-white/50">Your invite link</p>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={inviteUrl}
                  aria-label="Your invite link"
                  onFocus={(e) => e.currentTarget.select()}
                  className="h-9 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#111113] px-3 text-xs text-white/80 outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleCopy("link", inviteUrl)}
                  className="h-9 shrink-0 rounded-lg bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90"
                >
                  {copiedTarget === "link" ? "Copied ✓" : "Copy Link"}
                </button>
              </div>
            </div>
          </div>

          {/* MANUAL CODE REDEMPTION (WHEN referred_by_user_id IS EMPTY) */}
          {!summary.referred_by_user_id && !summary.invitee_reward_claimed && (
            <form
              onSubmit={handleRedeem}
              className="mt-4 rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor={`${id || "referral"}-redeem-input`}
                  className="text-xs font-medium text-white/80"
                >
                  Have a friend&apos;s referral code?
                </label>
                {summary.can_redeem_code && remainingWindow && (
                  <span className="text-[11px] text-emerald-300/90">
                    24h signup window &middot; {remainingWindow} left
                  </span>
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  id={`${id || "referral"}-redeem-input`}
                  type="text"
                  value={redeemInput}
                  onChange={(e) =>
                    setRedeemInput(
                      e.target.value.toUpperCase().replace(/\s+/g, "")
                    )
                  }
                  disabled={!summary.can_redeem_code || isRedeeming}
                  maxLength={24}
                  placeholder="Enter code (e.g. STUDY-7K4M)"
                  className="h-9 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#111113] px-3 font-mono text-xs uppercase tracking-wider outline-none focus:border-white/25 disabled:cursor-not-allowed disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={!summary.can_redeem_code || isRedeeming}
                  className="h-9 shrink-0 rounded-lg bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isRedeeming ? "Applying..." : "Apply Code"}
                </button>
              </div>

              {!summary.can_redeem_code && (
                <p className="mt-2 text-[11px] text-white/45">
                  Manual code redemption is available within 24 hours of account
                  creation. You can still earn 1 free month by inviting a
                  friend!
                </p>
              )}

              {redeemMessage && (
                <p
                  className={`mt-2 text-xs ${
                    redeemError ? "text-rose-300" : "text-emerald-300"
                  }`}
                >
                  {redeemMessage}
                </p>
              )}
            </form>
          )}
        </>
      )}
    </section>
  );
}
