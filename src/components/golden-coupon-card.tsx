"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import UserAvatar from "@/components/user-avatar";
import { playSubtleCue, triggerHaptic } from "@/lib/haptics-audio";
import { PRO_DISCOUNT_CODE } from "@/lib/site-config";
import {
  REFERRAL_REQUIRED_DAYS,
  REFERRAL_REQUIRED_MINUTES,
  formatStudyHoursProgress,
  loadReferralSummary,
  type ReferralRecord,
} from "@/lib/referrals";
import { supabase } from "@/lib/supabase";

const GOLDEN_TARGET_QUALIFIED_INVITES = 5;

type ProfileSnippet = {
  username: string | null;
  avatar_url: string | null;
};

export default function GoldenCouponCard({
  userId,
  referrerReferrals,
  onCopyInviteLink,
}: {
  userId: string;
  referrerReferrals?: ReferralRecord[];
  onCopyInviteLink?: () => void;
}) {
  const { toast } = useNotifications();
  const [fallbackReferrals, setFallbackReferrals] = useState<ReferralRecord[]>(
    []
  );
  const [profileByUserId, setProfileByUserId] = useState<
    Record<string, ProfileSnippet>
  >({});
  const [isLoading, setIsLoading] = useState(
    referrerReferrals === undefined
  );
  const [copiedCode, setCopiedCode] = useState(false);

  const referrals = useMemo(
    () =>
      referrerReferrals !== undefined ? referrerReferrals : fallbackReferrals,
    [fallbackReferrals, referrerReferrals]
  );

  const loadFallbackAndAvatars = useCallback(async () => {
    if (!userId) return;

    let resolvedRefs = referrerReferrals;
    if (resolvedRefs === undefined) {
      setIsLoading(true);
      const res = await loadReferralSummary();
      resolvedRefs = res.data?.referrer_referrals ?? [];
      setFallbackReferrals(resolvedRefs);
      setIsLoading(false);
    }

    const ids = Array.from(
      new Set(resolvedRefs.map((r) => r.referee_id).filter(Boolean))
    );
    if (ids.length === 0) {
      setProfileByUserId({});
      return;
    }

    const { data: profiles } = await supabase
      .from("profiles")
      .select("user_id, username, avatar_url")
      .in("user_id", ids);

    if (Array.isArray(profiles)) {
      const nextMap: Record<string, ProfileSnippet> = {};
      for (const p of profiles as Array<{
        user_id: string;
        username: string | null;
        avatar_url?: string | null;
      }>) {
        nextMap[p.user_id] = {
          username: p.username ?? null,
          avatar_url: p.avatar_url ?? null,
        };
      }
      setProfileByUserId(nextMap);
    }
  }, [referrerReferrals, userId]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (!active) return;
      await loadFallbackAndAvatars();
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadFallbackAndAvatars]);

  const completedRefs = useMemo(
    () => referrals.filter((r) => r.status === "completed"),
    [referrals]
  );

  const pendingRefs = useMemo(
    () =>
      referrals
        .filter((r) => r.status === "pending")
        .sort((a, b) => {
          const scoreA =
            a.total_study_minutes / REFERRAL_REQUIRED_MINUTES +
            a.active_days_count / REFERRAL_REQUIRED_DAYS;
          const scoreB =
            b.total_study_minutes / REFERRAL_REQUIRED_MINUTES +
            b.active_days_count / REFERRAL_REQUIRED_DAYS;
          return scoreB - scoreA;
        }),
    [referrals]
  );

  const completedCount = completedRefs.length;
  const unlocked = completedCount >= GOLDEN_TARGET_QUALIFIED_INVITES;
  const remaining = Math.max(
    0,
    GOLDEN_TARGET_QUALIFIED_INVITES - completedCount
  );
  const progressPct = Math.min(
    100,
    Math.round((completedCount / GOLDEN_TARGET_QUALIFIED_INVITES) * 100)
  );

  const handleCopyCoupon = async () => {
    try {
      await navigator.clipboard.writeText(PRO_DISCOUNT_CODE);
      triggerHaptic("success");
      playSubtleCue("goal");
      setCopiedCode(true);
      toast.achievement(
        `👑 ${PRO_DISCOUNT_CODE} Copied!`,
        "Use it at checkout to get StudyTracker Pro for $1/month."
      );
      window.setTimeout(() => setCopiedCode(false), 2500);
    } catch {
      toast.error("Copy failed", "Select the code and copy it manually.");
    }
  };

  return (
    <section
      id="golden-reward"
      className="relative overflow-hidden rounded-2xl border border-amber-400/45 bg-gradient-to-br from-amber-500/[0.16] via-yellow-500/[0.07] to-[#111113] p-5 shadow-[0_0_45px_-16px_rgba(245,158,11,0.45)] sm:p-6"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-amber-400/15 blur-3xl"
      />

      <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/45 bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-200">
              <span aria-hidden="true">👑</span>
              <span>Golden Reward</span>
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                unlocked
                  ? "border-yellow-300/60 bg-yellow-300/25 text-yellow-200 shadow-[0_0_15px_rgba(253,224,71,0.35)]"
                  : "border-amber-400/35 bg-amber-500/10 text-amber-200"
              }`}
            >
              {unlocked
                ? "✨ UNLOCKED"
                : `${Math.min(completedCount, GOLDEN_TARGET_QUALIFIED_INVITES)}/${GOLDEN_TARGET_QUALIFIED_INVITES} Completed Invites`}
            </span>
          </div>

          <h2 className="mt-2.5 text-lg font-bold tracking-tight text-white sm:text-xl">
            Unlock Pro for $1/month with 5 Qualified Invites
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-amber-100/75 sm:text-sm">
            Invite{" "}
            <strong className="text-amber-200">5 friends who complete the study requirements</strong>{" "}
            ({REFERRAL_REQUIRED_DAYS} distinct study days &amp;{" "}
            {Math.round(REFERRAL_REQUIRED_MINUTES / 60)} hours each) to unlock{" "}
            {unlocked ? (
              <>
                the golden{" "}
                <code className="rounded bg-amber-400/20 px-1.5 py-0.5 font-mono font-bold text-amber-200">
                  {PRO_DISCOUNT_CODE}
                </code>{" "}
                coupon
              </>
            ) : (
              <strong className="text-amber-200">
                the golden $1/month Pro coupon
              </strong>
            )}{" "}
            &mdash; dropping Pro from $3/month to{" "}
            <strong className="text-white">$1/month</strong>.
          </p>
        </div>
      </div>

      {/* Golden progress bar */}
      <div className="relative z-10 mt-4">
        <div className="flex items-center justify-between text-[11px] text-amber-200/80">
          <span>Qualified invites progress</span>
          <span className="font-mono font-semibold tabular-nums">
            {completedCount}/{GOLDEN_TARGET_QUALIFIED_INVITES}
          </span>
        </div>
        <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full border border-amber-400/25 bg-black/45">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 transition-all duration-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* 5 Golden Invite Slots */}
      <div className="relative z-10 mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {Array.from({ length: GOLDEN_TARGET_QUALIFIED_INVITES }, (_, idx) => {
          const completed = completedRefs[idx];
          if (completed) {
            const prof = profileByUserId[completed.referee_id];
            const uname =
              completed.partner_username || prof?.username || "student";
            return (
              <Link
                key={completed.id}
                href={`/profile?id=${encodeURIComponent(completed.referee_id)}`}
                className="flex flex-col items-center rounded-xl border border-amber-400/50 bg-amber-500/[0.14] p-2.5 text-center transition hover:border-amber-300/75 hover:bg-amber-500/[0.2]"
              >
                <UserAvatar
                  avatarUrl={prof?.avatar_url ?? null}
                  name={uname}
                  size="sm"
                />
                <p className="mt-1.5 w-full truncate font-mono text-[11px] font-semibold text-white">
                  @{uname}
                </p>
                <span className="mt-0.5 text-[10px] font-semibold text-amber-300">
                  ✓ Completed
                </span>
              </Link>
            );
          }

          const pendingIdx = idx - completedRefs.length;
          const pending = pendingIdx >= 0 ? pendingRefs[pendingIdx] : undefined;
          if (pending) {
            const prof = profileByUserId[pending.referee_id];
            const uname =
              pending.partner_username || prof?.username || "invited";
            const daysDone = Math.min(
              pending.active_days_count,
              REFERRAL_REQUIRED_DAYS
            );
            const hrsDone = formatStudyHoursProgress(
              pending.total_study_minutes
            );
            return (
              <Link
                key={pending.id}
                href={`/profile?id=${encodeURIComponent(pending.referee_id)}`}
                className="flex flex-col items-center rounded-xl border border-amber-400/30 bg-amber-500/[0.05] p-2.5 text-center transition hover:border-amber-300/50"
              >
                <UserAvatar
                  avatarUrl={prof?.avatar_url ?? null}
                  name={uname}
                  size="sm"
                />
                <p className="mt-1.5 w-full truncate font-mono text-[11px] font-semibold text-white/85">
                  @{uname}
                </p>
                <span className="mt-0.5 text-[10px] font-medium text-amber-200/80 tabular-nums">
                  {daysDone}/5d &middot; {hrsDone}/10h
                </span>
              </Link>
            );
          }

          return (
            <div
              key={`slot_${idx}`}
              className="flex flex-col items-center justify-center rounded-xl border border-dashed border-amber-400/25 bg-black/30 p-2.5 text-center"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-full border border-amber-400/25 bg-amber-500/[0.06] font-mono text-xs font-semibold text-amber-300/60">
                #{idx + 1}
              </div>
              <p className="mt-1.5 text-[11px] font-medium text-white/45">
                {isLoading ? "Checking..." : `Invite #${idx + 1}`}
              </p>
              <span className="mt-0.5 text-[10px] text-amber-200/45">
                Share your link
              </span>
            </div>
          );
        })}
      </div>

      {/* Reward Bar */}
      <div className="relative z-10 mt-4 rounded-xl border border-amber-400/30 bg-[#09090b]/85 p-3.5 sm:p-4">
        {unlocked ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                Golden Coupon Unlocked &middot; $1/Month Pro
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <code className="rounded-lg border border-amber-300/50 bg-amber-400/15 px-3 py-1 font-mono text-sm font-bold tracking-widest text-yellow-200 shadow-[0_0_20px_rgba(245,158,11,0.25)]">
                  {PRO_DISCOUNT_CODE}
                </code>
                <button
                  type="button"
                  onClick={handleCopyCoupon}
                  className="h-8 rounded-lg border border-amber-400/40 bg-[#111113] px-3 text-xs font-medium text-amber-200 transition hover:bg-amber-500/20"
                >
                  {copiedCode ? "Copied ✓" : `Copy ${PRO_DISCOUNT_CODE}`}
                </button>
              </div>
            </div>

            <Link
              href={`/pricing?code=${encodeURIComponent(PRO_DISCOUNT_CODE)}`}
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-r from-amber-300 via-yellow-300 to-amber-400 px-4 text-xs font-bold text-black transition hover:brightness-105 sm:text-sm"
            >
              Claim $1/mo Pro with {PRO_DISCOUNT_CODE} →
            </Link>
          </div>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5 text-xs text-white/75">
              <span aria-hidden="true" className="text-base">
                🔒
              </span>
              <span>
                <code className="mr-1.5 rounded border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 font-mono text-[11px] font-bold tracking-widest text-amber-200/70">
                  ••••••
                </code>
                Golden $1/mo coupon unlocks at 5/5 qualified invites &middot;{" "}
                <span className="text-amber-200">
                  {remaining} more to go
                </span>
              </span>
            </div>

            {onCopyInviteLink && (
              <button
                type="button"
                onClick={onCopyInviteLink}
                className="inline-flex h-8 shrink-0 items-center rounded-lg bg-gradient-to-r from-amber-300 to-yellow-400 px-3 text-xs font-semibold text-black transition hover:brightness-105"
              >
                Copy Invite Link
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
