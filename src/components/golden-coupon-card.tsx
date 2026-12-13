"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import UserAvatar from "@/components/user-avatar";
import { playSubtleCue, triggerHaptic } from "@/lib/haptics-audio";
import { PRO_DISCOUNT_CODE } from "@/lib/site-config";
import type { ReferralRecord } from "@/lib/referrals";
import { supabase } from "@/lib/supabase";

const GOLDEN_TARGET_ACTIVE_FRIENDS = 5;
const ACTIVE_WINDOW_DAYS = 30;

type ActiveFriendItem = {
  userId: string;
  username: string;
  avatarUrl: string | null;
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
  const [activeFriends, setActiveFriends] = useState<ActiveFriendItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);

  const loadActiveFriends = useCallback(async () => {
    if (!userId) return;
    setIsLoading(true);
    try {
      const { data: friendships } = await supabase
        .from("friendships")
        .select("requester_id, addressee_id")
        .eq("status", "accepted")
        .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);

      const friendIds = Array.from(
        new Set(
          (friendships || [])
            .map((row: { requester_id: string; addressee_id: string }) =>
              row.requester_id === userId ? row.addressee_id : row.requester_id
            )
            .filter(Boolean)
        )
      );

      const cutoffIso = new Date(
        Date.now() - ACTIVE_WINDOW_DAYS * 86_400_000
      ).toISOString();

      let recentFriendIds: string[] = [];
      if (friendIds.length > 0) {
        const { data: sessionRows } = await supabase
          .from("study_sessions")
          .select("user_id")
          .in("user_id", friendIds)
          .gt("duration", 0)
          .gte("created_at", cutoffIso)
          .limit(500);

        recentFriendIds = Array.from(
          new Set(
            (sessionRows || []).map((s: { user_id: string }) => s.user_id)
          )
        );
      }

      const activeSet = new Set<string>(recentFriendIds);
      const extraUsernameById: Record<string, string> = {};

      if (Array.isArray(referrerReferrals)) {
        for (const ref of referrerReferrals) {
          if (ref.status === "completed" || ref.active_days_count >= 1) {
            if (ref.referee_id) {
              activeSet.add(ref.referee_id);
              if (ref.partner_username) {
                extraUsernameById[ref.referee_id] = ref.partner_username;
              }
            }
          }
        }
      }

      const combinedIds = Array.from(activeSet);
      if (combinedIds.length === 0) {
        setActiveFriends([]);
        return;
      }

      const { data: profiles } = await supabase
        .from("profiles")
        .select("user_id, username, avatar_url")
        .in("user_id", combinedIds);

      const profileById = new Map<
        string,
        { username: string | null; avatar_url: string | null }
      >();
      if (Array.isArray(profiles)) {
        for (const p of profiles as Array<{
          user_id: string;
          username: string | null;
          avatar_url?: string | null;
        }>) {
          profileById.set(p.user_id, {
            username: p.username ?? null,
            avatar_url: p.avatar_url ?? null,
          });
        }
      }

      const nextList: ActiveFriendItem[] = combinedIds.map((id) => {
        const prof = profileById.get(id);
        return {
          userId: id,
          username:
            prof?.username || extraUsernameById[id] || "student",
          avatarUrl: prof?.avatar_url ?? null,
        };
      });

      setActiveFriends(nextList);
    } finally {
      setIsLoading(false);
    }
  }, [referrerReferrals, userId]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (!active) return;
      await loadActiveFriends();
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadActiveFriends]);

  const count = activeFriends.length;
  const unlocked = count >= GOLDEN_TARGET_ACTIVE_FRIENDS;
  const remaining = Math.max(0, GOLDEN_TARGET_ACTIVE_FRIENDS - count);
  const progressPct = Math.min(
    100,
    Math.round((count / GOLDEN_TARGET_ACTIVE_FRIENDS) * 100)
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
      toast.error("Copy failed", "Select STUDY1 and copy it manually.");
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
                : `${Math.min(count, GOLDEN_TARGET_ACTIVE_FRIENDS)}/${GOLDEN_TARGET_ACTIVE_FRIENDS} Active Friends`}
            </span>
          </div>

          <h2 className="mt-2.5 text-lg font-bold tracking-tight text-white sm:text-xl">
            Unlock Pro for $1/month with 5 Active Friends
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-amber-100/75 sm:text-sm">
            Add or invite <strong className="text-amber-200">5 active friends</strong>{" "}
            (friends who have tracked study time in the last 30 days) to unlock{" "}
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
          <span>Active friends progress</span>
          <span className="font-mono font-semibold tabular-nums">
            {count}/{GOLDEN_TARGET_ACTIVE_FRIENDS}
          </span>
        </div>
        <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full border border-amber-400/25 bg-black/45">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 transition-all duration-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* 5 Golden Friend Slots */}
      <div className="relative z-10 mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {Array.from({ length: GOLDEN_TARGET_ACTIVE_FRIENDS }, (_, idx) => {
          const friend = activeFriends[idx];
          if (friend) {
            return (
              <Link
                key={friend.userId}
                href={`/profile?id=${encodeURIComponent(friend.userId)}`}
                className="flex flex-col items-center rounded-xl border border-amber-400/40 bg-amber-500/[0.1] p-2.5 text-center transition hover:border-amber-300/65 hover:bg-amber-500/[0.16]"
              >
                <UserAvatar
                  avatarUrl={friend.avatarUrl}
                  name={friend.username}
                  size="sm"
                />
                <p className="mt-1.5 w-full truncate font-mono text-[11px] font-semibold text-white">
                  @{friend.username}
                </p>
                <span className="mt-0.5 text-[10px] font-semibold text-amber-300">
                  ✓ Active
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
                {isLoading ? "Checking..." : `Friend #${idx + 1}`}
              </p>
              <span className="mt-0.5 text-[10px] text-amber-200/45">
                Needs study activity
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
                Golden $1/mo coupon unlocks at 5/5 active friends &middot;{" "}
                <span className="text-amber-200">
                  {remaining} more active {remaining === 1 ? "friend" : "friends"} to go
                </span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/friends"
                className="inline-flex h-8 items-center rounded-lg border border-amber-400/35 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
              >
                Add Friends →
              </Link>
              {onCopyInviteLink && (
                <button
                  type="button"
                  onClick={onCopyInviteLink}
                  className="inline-flex h-8 items-center rounded-lg bg-gradient-to-r from-amber-300 to-yellow-400 px-3 text-xs font-semibold text-black transition hover:brightness-105"
                >
                  Copy Invite Link
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
