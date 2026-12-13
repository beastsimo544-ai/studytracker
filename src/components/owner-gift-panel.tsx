"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import { ProBadge } from "@/components/pro-gate-badge";
import UserAvatar from "@/components/user-avatar";
import { dispatchBillingUpdated, isProfileRowPro } from "@/lib/billing";
import { formatCountryBadge } from "@/lib/country-format";
import {
  adminGetPlatformMetrics,
  type OwnerPlatformMetrics,
} from "@/lib/owner-insights";
import {
  adminCreatePromoCode,
  adminGiftProToUser,
  adminListAllUsers,
  adminListPromoCodes,
  adminTogglePromoCode,
  type AdminUserDirectoryRow,
  type PromoCodeRow,
} from "@/lib/promo-codes";
import { SITE_URL } from "@/lib/site-config";

function formatDirectoryStudyTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  if (safe < 60) return "0m";
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

const DURATION_OPTIONS = [
  { label: "7 Days", days: 7, lifetime: false },
  { label: "1 Month", days: 30, lifetime: false },
  { label: "3 Months", days: 90, lifetime: false },
  { label: "1 Year", days: 365, lifetime: false },
  { label: "Lifetime VIP", days: 0, lifetime: true },
] as const;

export default function OwnerGiftPanel({ userId }: { userId: string }) {
  const { toast } = useNotifications();

  // Direct Gift by username or email
  const [targetIdentifier, setTargetIdentifier] = useState("");
  const [giftDurationIdx, setGiftDurationIdx] = useState(1); // default 1 Month
  const [isGiftingUser, setIsGiftingUser] = useState(false);

  // Code Generator
  const [customCode, setCustomCode] = useState("");
  const [codeDurationIdx, setCodeDurationIdx] = useState(1); // default 1 Month
  const [maxUses, setMaxUses] = useState(1);
  const [expiresInDays, setExpiresInDays] = useState<string>("");
  const [codeNote, setCodeNote] = useState("");
  const [isCreatingCode, setIsCreatingCode] = useState(false);

  // Promo list
  const [codes, setCodes] = useState<PromoCodeRow[]>([]);
  const [isLoadingCodes, setIsLoadingCodes] = useState(true);
  const [togglingCode, setTogglingCode] = useState<string | null>(null);

  // All users & countries directory
  const [directoryUsers, setDirectoryUsers] = useState<AdminUserDirectoryRow[]>(
    []
  );
  const [userSearch, setUserSearch] = useState("");
  const [isLoadingDirectory, setIsLoadingDirectory] = useState(true);
  const [directorySchemaMissing, setDirectorySchemaMissing] = useState(false);

  // Platform KPI metrics (Owner Only)
  const [platformMetrics, setPlatformMetrics] =
    useState<OwnerPlatformMetrics | null>(null);
  const [isLoadingMetrics, setIsLoadingMetrics] = useState(true);

  const loadCodes = useCallback(async () => {
    setIsLoadingCodes(true);
    const res = await adminListPromoCodes();
    if (res.ok) {
      setCodes(res.codes);
    }
    setIsLoadingCodes(false);
  }, []);

  const loadDirectory = useCallback(async (searchTerm = "") => {
    setIsLoadingDirectory(true);
    const res = await adminListAllUsers(searchTerm, 200);
    if (res.ok) {
      setDirectoryUsers(res.users);
      setDirectorySchemaMissing(false);
    } else if (res.schemaMissing) {
      setDirectorySchemaMissing(true);
    }
    setIsLoadingDirectory(false);
  }, []);

  const loadPlatformMetrics = useCallback(async () => {
    setIsLoadingMetrics(true);
    const res = await adminGetPlatformMetrics();
    if (res.ok && res.metrics) {
      setPlatformMetrics(res.metrics);
    }
    setIsLoadingMetrics(false);
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (!active) return;
      await Promise.all([
        loadCodes(),
        loadDirectory(""),
        loadPlatformMetrics(),
      ]);
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadCodes, loadDirectory, loadPlatformMetrics, userId]);

  const handleGiftUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const ident = targetIdentifier.trim();
    if (!ident || isGiftingUser) return;

    const chosen = DURATION_OPTIONS[giftDurationIdx] ?? DURATION_OPTIONS[1];
    setIsGiftingUser(true);
    const res = await adminGiftProToUser(ident, chosen.days, chosen.lifetime);
    setIsGiftingUser(false);

    if (!res.ok) {
      toast.error("Could not gift Pro", res.error);
      return;
    }

    if (res.userId === userId) {
      dispatchBillingUpdated();
    }

    setTargetIdentifier("");
    const who = res.username ? `@${res.username}` : res.email || ident;
    toast.achievement(
      `🎁 Granted ${chosen.label} Pro!`,
      `${who} now has StudyTracker Pro unlocked.`
    );
  };

  const handleCreateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreatingCode) return;

    const chosen = DURATION_OPTIONS[codeDurationIdx] ?? DURATION_OPTIONS[1];
    const parsedExp = expiresInDays ? Number(expiresInDays) : null;

    setIsCreatingCode(true);
    const res = await adminCreatePromoCode({
      code: customCode,
      durationDays: chosen.days,
      isLifetime: chosen.lifetime,
      maxUses: Math.max(1, Math.min(10000, Number(maxUses) || 1)),
      expiresInDays:
        parsedExp && Number.isFinite(parsedExp) && parsedExp > 0
          ? parsedExp
          : null,
      note: codeNote,
    });
    setIsCreatingCode(false);

    if (!res.ok || !res.promo) {
      toast.error("Could not create gift code", res.error);
      return;
    }

    setCodes((prev) => [res.promo!, ...prev]);
    setCustomCode("");
    setCodeNote("");
    toast.success(
      `Gift code ${res.promo.code} created!`,
      `${chosen.label} · Max ${res.promo.max_uses} ${res.promo.max_uses === 1 ? "use" : "uses"}`
    );
  };

  const handleToggleCode = async (row: PromoCodeRow) => {
    if (togglingCode) return;
    setTogglingCode(row.code);
    const nextActive = !row.active;
    const res = await adminTogglePromoCode(row.code, nextActive);
    setTogglingCode(null);

    if (!res.ok) {
      toast.error("Could not update code", res.error);
      return;
    }

    setCodes((prev) =>
      prev.map((c) => (c.code === row.code ? { ...c, active: nextActive } : c))
    );
    toast.info(
      nextActive ? `Enabled ${row.code}` : `Disabled ${row.code}`
    );
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied!`, text);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  return (
    <section className="mt-4 rounded-2xl border border-amber-400/35 bg-gradient-to-br from-amber-500/[0.08] via-[#111113] to-[#111113] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-white">
              👑 Owner Gift &amp; Promo Manager
            </h2>
            <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-amber-200 uppercase">
              Admin Only
            </span>
          </div>
          <p className="mt-0.5 text-xs text-white/60">
            Only visible to your owner account. Grant Pro directly to any user
            or generate single-use / limited giveaway gift codes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            void loadCodes();
            void loadDirectory(userSearch);
            void loadPlatformMetrics();
          }}
          className="h-8 rounded-lg border border-white/15 bg-[#09090b] px-3 text-xs font-medium text-white/80 transition hover:border-white/30 hover:text-white"
        >
          Refresh
        </button>
      </div>

      {/* 0. Platform Metrics (Owner Only) */}
      <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-white">
            📊 Platform Metrics (Owner Only)
          </p>
          <span className="text-[10px] font-medium text-amber-200/80">
            Live DB overview
          </span>
        </div>

        {isLoadingMetrics ? (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            <div className="h-14 animate-pulse rounded-lg bg-white/[0.04]" />
            <div className="h-14 animate-pulse rounded-lg bg-white/[0.04]" />
            <div className="h-14 animate-pulse rounded-lg bg-white/[0.04]" />
            <div className="h-14 animate-pulse rounded-lg bg-white/[0.04]" />
            <div className="h-14 animate-pulse rounded-lg bg-white/[0.04]" />
            <div className="h-14 animate-pulse rounded-lg bg-white/[0.04]" />
          </div>
        ) : !platformMetrics ? (
          <p className="mt-2.5 text-xs text-white/45">
            Run <span className="font-mono text-amber-200">20261213_owner_user_insights.sql</span> to view platform metrics &amp; social graph counts.
          </p>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-lg border border-white/[0.07] bg-[#111113] p-2.5">
                <p className="text-[10px] text-white/45">Total Users</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-white tabular-nums">
                  {platformMetrics.total_users}
                </p>
                <p className="text-[10px] text-emerald-300/85 tabular-nums">
                  +{platformMetrics.new_users_7d} in 7d
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.07] bg-[#111113] p-2.5">
                <p className="text-[10px] text-white/45">Active Users</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-emerald-300 tabular-nums">
                  {platformMetrics.active_users_24h} (24h)
                </p>
                <p className="text-[10px] text-white/50 tabular-nums">
                  {platformMetrics.active_users_7d} in 7d
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.07] bg-[#111113] p-2.5">
                <p className="text-[10px] text-white/45">Pro &amp; Trials</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-amber-300 tabular-nums">
                  {platformMetrics.pro_users} Pro
                </p>
                <p className="text-[10px] text-white/50 tabular-nums">
                  {platformMetrics.free_trial_users} trials claimed
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.07] bg-[#111113] p-2.5">
                <p className="text-[10px] text-white/45">Total Studied</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-white tabular-nums">
                  {Math.floor(platformMetrics.total_study_seconds / 3600)}h
                </p>
                <p className="text-[10px] text-white/50 tabular-nums">
                  {platformMetrics.total_sessions} sessions
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.07] bg-[#111113] p-2.5">
                <p className="text-[10px] text-white/45">Friendships</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-sky-300 tabular-nums">
                  {platformMetrics.accepted_friendships} active
                </p>
                <p className="text-[10px] text-white/50 tabular-nums">
                  {platformMetrics.pending_friend_requests} pending reqs
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.07] bg-[#111113] p-2.5">
                <p className="text-[10px] text-white/45">Invite Referrals</p>
                <p className="mt-0.5 font-mono text-sm font-bold text-white tabular-nums">
                  {platformMetrics.completed_referrals}/{platformMetrics.total_referrals}
                </p>
                <p className="text-[10px] text-white/50 tabular-nums">
                  {platformMetrics.pending_referrals} in progress
                </p>
              </div>
            </div>

            {platformMetrics.top_countries.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] text-white/45">Top countries:</span>
                {platformMetrics.top_countries.map((c) => {
                  const badge = formatCountryBadge(c.country_code);
                  if (!badge) return null;
                  return (
                    <span
                      key={c.country_code}
                      className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-[#111113] px-2 py-0.5 text-[10px] text-white/75 tabular-nums"
                    >
                      <span aria-hidden="true">{badge.flag}</span>
                      <span>{badge.name}</span>
                      <span className="font-mono text-white/50">({c.users_count})</span>
                    </span>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* 1. Direct Gift to User */}
      <form
        onSubmit={handleGiftUser}
        className="mt-4 rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5 sm:p-4"
      >
        <p className="text-xs font-semibold text-white">
          ⚡ Direct Gift by @username or Email (Zero Leak Risk)
        </p>
        <p className="mt-0.5 text-[11px] text-white/50">
          Instantly unlock StudyTracker Pro on any account without needing a
          code or card.
        </p>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {DURATION_OPTIONS.map((opt, idx) => (
            <button
              key={opt.label}
              type="button"
              onClick={() => setGiftDurationIdx(idx)}
              className={`h-7 rounded-lg border px-2.5 text-[11px] font-semibold transition ${
                giftDurationIdx === idx
                  ? "border-amber-400/50 bg-amber-400/20 text-amber-200"
                  : "border-white/10 bg-[#111113] text-white/65 hover:text-white"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={targetIdentifier}
            onChange={(e) => setTargetIdentifier(e.target.value)}
            placeholder="@username or email@example.com"
            required
            className="h-9 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#111113] px-3 text-xs text-white outline-none focus:border-white/25 sm:text-sm"
          />
          <button
            type="submit"
            disabled={isGiftingUser || !targetIdentifier.trim()}
            className="h-9 shrink-0 rounded-lg bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
          >
            {isGiftingUser ? "Granting..." : "Grant Free Pro"}
          </button>
        </div>
      </form>

      {/* 2. Generate Shareable Gift Code */}
      <form
        onSubmit={handleCreateCode}
        className="mt-3.5 rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5 sm:p-4"
      >
        <p className="text-xs font-semibold text-white">
          🎟️ Generate Gift / Giveaway Code
        </p>
        <p className="mt-0.5 text-[11px] text-white/50">
          Leave code blank for a random 1-use code (`PRO-...`), or set a custom
          giveaway code with a max redemptions cap.
        </p>

        <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
          <div>
            <label className="text-[11px] text-white/55">
              Custom Code (optional)
            </label>
            <input
              type="text"
              value={customCode}
              onChange={(e) =>
                setCustomCode(
                  e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "")
                )
              }
              maxLength={32}
              placeholder="Blank = auto (PRO-XXXXXX)"
              className="mt-1 h-9 w-full rounded-lg border border-white/10 bg-[#111113] px-3 font-mono text-xs uppercase text-white outline-none focus:border-white/25"
            />
          </div>

          <div>
            <label className="text-[11px] text-white/55">Pro Duration</label>
            <select
              value={codeDurationIdx}
              onChange={(e) => setCodeDurationIdx(Number(e.target.value))}
              className="mt-1 h-9 w-full rounded-lg border border-white/10 bg-[#111113] px-3 text-xs text-white outline-none focus:border-white/25"
            >
              {DURATION_OPTIONS.map((opt, idx) => (
                <option key={opt.label} value={idx}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] text-white/55">
              Max Redemptions (Uses)
            </label>
            <input
              type="number"
              min={1}
              max={10000}
              value={maxUses}
              onChange={(e) =>
                setMaxUses(Math.max(1, Number(e.target.value) || 1))
              }
              className="mt-1 h-9 w-full rounded-lg border border-white/10 bg-[#111113] px-3 text-xs tabular-nums text-white outline-none focus:border-white/25"
            />
          </div>

          <div>
            <label className="text-[11px] text-white/55">
              Code Expires After
            </label>
            <select
              value={expiresInDays}
              onChange={(e) => setExpiresInDays(e.target.value)}
              className="mt-1 h-9 w-full rounded-lg border border-white/10 bg-[#111113] px-3 text-xs text-white outline-none focus:border-white/25"
            >
              <option value="">Never expires</option>
              <option value="1">24 hours</option>
              <option value="7">7 days</option>
              <option value="30">30 days</option>
            </select>
          </div>
        </div>

        <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={codeNote}
            onChange={(e) => setCodeNote(e.target.value)}
            maxLength={120}
            placeholder="Internal note (e.g. For @ahmed, TikTok drop)"
            className="h-9 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#111113] px-3 text-xs text-white outline-none focus:border-white/25"
          />
          <button
            type="submit"
            disabled={isCreatingCode}
            className="h-9 shrink-0 rounded-lg bg-emerald-400 px-4 text-xs font-bold text-black transition hover:bg-emerald-300 disabled:opacity-50"
          >
            {isCreatingCode ? "Creating..." : "+ Generate Code"}
          </button>
        </div>
      </form>

      {/* 3. Created Codes List */}
      <div className="mt-4">
        <p className="text-xs font-semibold text-white/80">
          Your Generated Gift Codes ({codes.length})
        </p>

        {isLoadingCodes ? (
          <p className="mt-2 text-xs text-white/45">Loading codes...</p>
        ) : codes.length === 0 ? (
          <p className="mt-2 text-xs text-white/45">
            No gift codes created yet. Generate one above to share!
          </p>
        ) : (
          <div className="mt-2 space-y-2">
            {codes.map((row) => {
              const isExhausted = row.uses_count >= row.max_uses;
              const claimUrl = `${SITE_URL}/pricing?code=${encodeURIComponent(row.code)}`;
              const rewardText = row.is_lifetime
                ? "Lifetime VIP"
                : `${row.duration_days ?? 30}d Pro`;

              return (
                <div
                  key={row.code}
                  className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/[0.08] bg-[#09090b] px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-white sm:text-sm">
                        {row.code}
                      </span>
                      <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                        {rewardText}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                          !row.active
                            ? "bg-rose-500/15 text-rose-300"
                            : isExhausted
                              ? "bg-white/10 text-white/55"
                              : "bg-sky-500/15 text-sky-200"
                        }`}
                      >
                        {!row.active
                          ? "Disabled"
                          : isExhausted
                            ? `Full (${row.uses_count}/${row.max_uses})`
                            : `${row.uses_count}/${row.max_uses} used`}
                      </span>
                    </div>

                    {row.note && (
                      <p className="mt-0.5 truncate text-[11px] text-white/50">
                        {row.note}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void copyText(row.code, "Gift code")}
                      className="h-7 rounded-lg border border-white/15 bg-[#111113] px-2.5 text-[11px] font-medium text-white/80 transition hover:border-white/30 hover:text-white"
                    >
                      Copy Code
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyText(claimUrl, "Claim link")}
                      className="h-7 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 text-[11px] font-medium text-emerald-200 transition hover:bg-emerald-500/20"
                    >
                      Copy Link
                    </button>
                    <button
                      type="button"
                      disabled={togglingCode === row.code}
                      onClick={() => void handleToggleCode(row)}
                      className="h-7 rounded-lg border border-white/12 px-2.5 text-[11px] text-white/65 transition hover:border-rose-400/35 hover:text-rose-200 disabled:opacity-50"
                    >
                      {row.active ? "Disable" : "Enable"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. All Users & Countries Directory */}
      <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold text-white">
              🌍 All Users &amp; Countries ({directoryUsers.length})
            </p>
            <p className="mt-0.5 text-[11px] text-white/50">
              Browse and open any user&apos;s profile and country even if you are not friends.
            </p>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadDirectory(userSearch);
            }}
            className="flex w-full items-center gap-1.5 sm:w-auto"
          >
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search @username or country (e.g. MA)..."
              className="h-8 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#111113] px-2.5 text-xs text-white placeholder-white/35 outline-none focus:border-white/25 sm:w-56"
            />
            <button
              type="submit"
              className="h-8 shrink-0 rounded-lg border border-white/15 bg-[#111113] px-2.5 text-xs font-medium text-white/85 transition hover:border-white/30 hover:text-white"
            >
              Search
            </button>
          </form>
        </div>

        {directorySchemaMissing ? (
          <p className="mt-3 text-xs text-amber-200/80">
            Run migration <span className="font-mono">20261213_owner_full_profile_access.sql</span> in Supabase to enable the full user directory.
          </p>
        ) : isLoadingDirectory ? (
          <p className="mt-3 text-xs text-white/45">Loading users...</p>
        ) : directoryUsers.length === 0 ? (
          <p className="mt-3 text-xs text-white/45">No matching users found.</p>
        ) : (
          <div className="mt-3 max-h-80 space-y-2 overflow-y-auto pr-1">
            {directoryUsers.map((u) => {
              const badge = formatCountryBadge(u.country_code);
              const isProUser = isProfileRowPro(u);
              return (
                <div
                  key={u.user_id}
                  className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/[0.07] bg-[#111113] px-3 py-2"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <UserAvatar
                      avatarUrl={u.avatar_url}
                      name={u.username}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate font-mono text-xs font-semibold text-white">
                          @{u.username}
                        </span>
                        {isProUser && <ProBadge size="xs" />}
                        {badge ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-white/80">
                            <span aria-hidden="true">{badge.flag}</span>
                            <span>{badge.name}</span>
                          </span>
                        ) : (
                          <span className="rounded-full border border-white/10 bg-white/[0.02] px-2 py-0.5 text-[10px] text-white/35">
                            No country yet
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-white/45 tabular-nums">
                        <span>
                          {formatDirectoryStudyTime(u.total_study_seconds)} studied total
                        </span>
                        {typeof u.sessions_count === "number" && (
                          <span>&middot; {u.sessions_count} sessions</span>
                        )}
                        {typeof u.friends_count === "number" && (
                          <span className="text-emerald-300/80">
                            &middot; 👥 {u.friends_count} {u.friends_count === 1 ? "friend" : "friends"}
                          </span>
                        )}
                        {((u.sent_requests_count ?? 0) > 0 ||
                          (u.received_requests_count ?? 0) > 0) && (
                          <span className="text-amber-300/85">
                            &middot; ↑{u.sent_requests_count ?? 0} sent / ↓
                            {u.received_requests_count ?? 0} received
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  <Link
                    href={`/profile?id=${encodeURIComponent(u.user_id)}`}
                    className="inline-flex h-7 shrink-0 items-center rounded-lg border border-white/15 bg-[#09090b] px-2.5 text-[11px] font-medium text-white/85 transition hover:border-white/30 hover:text-white"
                  >
                    View Profile →
                  </Link>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
