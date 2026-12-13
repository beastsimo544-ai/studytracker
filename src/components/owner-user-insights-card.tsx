"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import UserAvatar from "@/components/user-avatar";
import { formatCountryBadge } from "@/lib/country-format";
import {
  adminGetUserInsights,
  type OwnerFriendLink,
  type OwnerUserInsights,
} from "@/lib/owner-insights";

type InspectorTab = "friends" | "sent" | "received" | "referrals";

function formatDur(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  if (safe === 0) return "0m";
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m`;
  return `${safe}s`;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function FriendConnectionRow({
  item,
  badgeLabel,
  badgeClass,
}: {
  item: OwnerFriendLink;
  badgeLabel: string;
  badgeClass: string;
}) {
  const country = formatCountryBadge(item.country_code);
  return (
    <Link
      href={`/profile?id=${encodeURIComponent(item.user_id)}`}
      className="flex items-center justify-between gap-2.5 rounded-xl border border-white/[0.08] bg-[#09090b] px-3 py-2 transition hover:border-amber-400/35 hover:bg-white/[0.03]"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <UserAvatar
          avatarUrl={item.avatar_url}
          name={item.username}
          size="xs"
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="truncate font-mono text-xs font-semibold text-white">
              @{item.username}
            </span>
            {country && (
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-white/75">
                <span aria-hidden="true">{country.flag}</span>
                <span>{country.name}</span>
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[10px] text-white/45">
            {formatDateTime(item.created_at)}
          </p>
        </div>
      </div>
      <span
        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badgeClass}`}
      >
        {badgeLabel}
      </span>
    </Link>
  );
}

export default function OwnerUserInsightsCard({
  targetUserId,
}: {
  targetUserId: string;
}) {
  const [insights, setInsights] = useState<OwnerUserInsights | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [activeTab, setActiveTab] = useState<InspectorTab>("friends");
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadInsights = useCallback(async () => {
    if (!targetUserId) return;
    setIsLoading(true);
    const res = await adminGetUserInsights(targetUserId);
    setNowMs(Date.now());
    if (res.ok && res.data) {
      setInsights(res.data);
      setSchemaMissing(false);
      setErrorMsg("");
    } else {
      setInsights(null);
      setSchemaMissing(Boolean(res.schemaMissing));
      setErrorMsg(res.error || "");
    }
    setIsLoading(false);
  }, [targetUserId]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (!active) return;
      await loadInsights();
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadInsights]);

  const acct = insights?.account;
  const met = insights?.metrics;

  const planSummary = acct
    ? acct.is_comped
      ? "Lifetime / Comped VIP"
      : acct.plan === "pro"
        ? `Paid Pro (${acct.subscription_status || "active"})`
        : acct.premium_expires_at &&
            new Date(acct.premium_expires_at).getTime() > nowMs
          ? `Trial / Gift Pro until ${formatDateTime(acct.premium_expires_at)}`
          : acct.free_trial_claimed
            ? "Free (Trial Used)"
            : "Free (Trial Available)"
    : "—";

  const friendsCount = insights?.friends.length ?? 0;
  const sentCount = insights?.sent_friend_requests.length ?? 0;
  const receivedCount = insights?.received_friend_requests.length ?? 0;
  const referralsCount = insights?.referrals_sent.length ?? 0;

  return (
    <section
      aria-label="Owner-Only User Insights"
      className="mt-5 rounded-2xl border border-amber-400/35 bg-gradient-to-br from-amber-500/[0.08] via-[#111113] to-[#111113] p-4 sm:mt-6 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-amber-400/15 pb-3.5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold text-white sm:text-base">
              👑 Owner-Only User Insights &amp; Connections
            </h2>
            <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">
              Visible Only to Owner
            </span>
          </div>
          <p className="mt-0.5 text-xs text-white/55">
            Private metrics, friends list, sent/received pending invitations, and referrals for this account.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadInsights()}
          className="h-8 shrink-0 rounded-lg border border-white/15 bg-[#09090b] px-3 text-xs font-medium text-white/80 transition hover:border-white/30 hover:text-white"
        >
          Refresh
        </button>
      </div>

      {isLoading ? (
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="h-16 animate-pulse rounded-xl bg-white/[0.04]" />
          <div className="h-16 animate-pulse rounded-xl bg-white/[0.04]" />
          <div className="h-16 animate-pulse rounded-xl bg-white/[0.04]" />
          <div className="h-16 animate-pulse rounded-xl bg-white/[0.04]" />
        </div>
      ) : schemaMissing ? (
        <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-100">
          Run <code className="font-mono">supabase/migrations/20261213_owner_user_insights.sql</code> in Supabase SQL Editor to enable full owner-only user insights and friend/invitation inspection.
        </p>
      ) : !insights || !acct || !met ? (
        <p className="mt-4 text-xs text-rose-300">
          {errorMsg || "Unable to load owner insights for this user."}
        </p>
      ) : (
        <>
          {/* Account & Activity Metrics Grid */}
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-white/[0.07] bg-[#09090b] p-3">
              <p className="text-[10px] uppercase tracking-wider text-white/45">
                Email
              </p>
              <p className="mt-1 truncate font-mono text-xs text-white/90">
                {acct.email || "—"}
              </p>
              <p className="mt-0.5 text-[10px] text-white/45">
                Joined {formatDateTime(acct.created_at)}
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.07] bg-[#09090b] p-3">
              <p className="text-[10px] uppercase tracking-wider text-white/45">
                Plan &amp; Last Login
              </p>
              <p className="mt-1 truncate text-xs font-semibold text-amber-200">
                {planSummary}
              </p>
              <p className="mt-0.5 text-[10px] text-white/45">
                Sign-in {formatDateTime(acct.last_sign_in_at)}
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.07] bg-[#09090b] p-3">
              <p className="text-[10px] uppercase tracking-wider text-white/45">
                Study Activity
              </p>
              <p className="mt-1 font-mono text-xs font-semibold text-emerald-300 tabular-nums">
                {formatDur(met.total_study_seconds)} total
              </p>
              <p className="mt-0.5 text-[10px] text-white/45 tabular-nums">
                7d: {formatDur(met.last_7d_seconds)} &middot; 30d:{" "}
                {formatDur(met.last_30d_seconds)}
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.07] bg-[#09090b] p-3">
              <p className="text-[10px] uppercase tracking-wider text-white/45">
                Sessions &amp; Setup
              </p>
              <p className="mt-1 font-mono text-xs font-semibold text-white tabular-nums">
                {met.sessions_count} sessions ({met.active_days_count}d)
              </p>
              <p className="mt-0.5 text-[10px] text-white/45 tabular-nums">
                {met.subjects_count} subj &middot; {met.exams_count} exams &middot;{" "}
                {met.groups_count} grp
              </p>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-white/50 tabular-nums">
            <span>Avg session: {formatDur(met.avg_session_seconds)}</span>
            <span>Longest: {formatDur(met.longest_session_seconds)}</span>
            <span>Last session: {formatDateTime(met.last_session_at)}</span>
            {acct.referral_code && (
              <span>
                Ref code:{" "}
                <code className="font-mono text-white/80">
                  {acct.referral_code}
                </code>
              </span>
            )}
          </div>

          {/* Friends & Invitations Tabs */}
          <div className="mt-4 flex flex-wrap gap-1.5 border-t border-white/[0.07] pt-4">
            <button
              type="button"
              onClick={() => setActiveTab("friends")}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                activeTab === "friends"
                  ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                  : "border-white/10 bg-[#09090b] text-white/60 hover:text-white"
              }`}
            >
              Friends ({friendsCount})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("sent")}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                activeTab === "sent"
                  ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                  : "border-white/10 bg-[#09090b] text-white/60 hover:text-white"
              }`}
            >
              Pending Sent ({sentCount})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("received")}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                activeTab === "received"
                  ? "border-sky-400/50 bg-sky-500/15 text-sky-200"
                  : "border-white/10 bg-[#09090b] text-white/60 hover:text-white"
              }`}
            >
              Received Requests ({receivedCount})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("referrals")}
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                activeTab === "referrals"
                  ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                  : "border-white/10 bg-[#09090b] text-white/60 hover:text-white"
              }`}
            >
              Invite Referrals ({referralsCount})
            </button>
          </div>

          <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
            {activeTab === "friends" &&
              (friendsCount === 0 ? (
                <p className="text-xs text-white/45">No accepted friends yet.</p>
              ) : (
                insights.friends.map((f) => (
                  <FriendConnectionRow
                    key={f.friendship_id}
                    item={f}
                    badgeLabel="Friend"
                    badgeClass="border-emerald-500/35 bg-emerald-500/12 text-emerald-300"
                  />
                ))
              ))}

            {activeTab === "sent" &&
              (sentCount === 0 ? (
                <p className="text-xs text-white/45">
                  No outgoing pending friend invitations.
                </p>
              ) : (
                insights.sent_friend_requests.map((f) => (
                  <FriendConnectionRow
                    key={f.friendship_id}
                    item={f}
                    badgeLabel="Pending Sent"
                    badgeClass="border-amber-400/35 bg-amber-500/12 text-amber-200"
                  />
                ))
              ))}

            {activeTab === "received" &&
              (receivedCount === 0 ? (
                <p className="text-xs text-white/45">
                  No incoming pending friend requests.
                </p>
              ) : (
                insights.received_friend_requests.map((f) => (
                  <FriendConnectionRow
                    key={f.friendship_id}
                    item={f}
                    badgeLabel="Received Pending"
                    badgeClass="border-sky-400/35 bg-sky-500/12 text-sky-200"
                  />
                ))
              ))}

            {activeTab === "referrals" && (
              <div className="space-y-2">
                {insights.invited_by && (
                  <div className="rounded-xl border border-sky-400/25 bg-sky-500/[0.06] px-3 py-2 text-xs text-sky-200">
                    Joined via invite from{" "}
                    <Link
                      href={`/profile?id=${encodeURIComponent(insights.invited_by.user_id)}`}
                      className="font-mono font-semibold underline"
                    >
                      @{insights.invited_by.username}
                    </Link>{" "}
                    ({insights.invited_by.status})
                  </div>
                )}
                {referralsCount === 0 ? (
                  <p className="text-xs text-white/45">
                    Has not referred any signups via invite link yet.
                  </p>
                ) : (
                  insights.referrals_sent.map((ref) => (
                    <Link
                      key={ref.referral_id}
                      href={`/profile?id=${encodeURIComponent(ref.user_id)}`}
                      className="flex items-center justify-between gap-2.5 rounded-xl border border-white/[0.08] bg-[#09090b] px-3 py-2 transition hover:border-amber-400/35"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <UserAvatar
                          avatarUrl={ref.avatar_url}
                          name={ref.username}
                          size="xs"
                        />
                        <div className="min-w-0 flex-1">
                          <span className="truncate font-mono text-xs font-semibold text-white">
                            @{ref.username}
                          </span>
                          <p className="mt-0.5 text-[10px] text-white/50 tabular-nums">
                            {ref.active_days_count}/5d &middot;{" "}
                            {Math.floor(ref.total_study_minutes / 60)}h{" "}
                            {ref.total_study_minutes % 60}m / 10h
                          </p>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                          ref.status === "completed"
                            ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                            : "border-amber-400/35 bg-amber-500/12 text-amber-200"
                        }`}
                      >
                        {ref.status === "completed" ? "Completed ✓" : "Pending"}
                      </span>
                    </Link>
                  ))
                )}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
