"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import NameplateEffect, {
  getNameplateBorderClass,
} from "@/components/nameplate-effect";
import ProfileEffectOverlay, {
  ProfileEffectPill,
} from "@/components/profile-effect-overlay";
import UserAvatar from "@/components/user-avatar";
import NowPlayingPill from "@/components/now-playing-pill";
import { isLiveBreakStatus, parseLiveBreakStatus } from "@/lib/break-tracker";
import { formatCountryBadge } from "@/lib/country-format";
import {
  getNameplateEffectById,
  resolveDisplayNameplateFromProfileEffect,
} from "@/lib/nameplate-effects";
import { parseProfileEffectBundle } from "@/lib/profile-effects";
import { supabase } from "@/lib/supabase";

type PublicExam = {
  title: string;
  subject: string | null;
  exam_date: string;
};

type PublicStudyProfilePayload = {
  found: boolean;
  username?: string;
  avatar_url?: string | null;
  profile_quote?: string | null;
  profile_effect?: string | null;
  country_code?: string | null;
  daily_goal_minutes?: number;
  is_studying_now?: boolean;
  studying_subject?: string | null;
  now_playing?: unknown;
  total_study_seconds?: number;
  today_study_seconds?: number;
  week_study_seconds?: number;
  days_studied?: number;
  current_streak?: number;
  upcoming_exams?: PublicExam[];
};

function formatHoursMinutes(totalSeconds: number): string {
  const mins = Math.floor(Math.max(0, totalSeconds) / 60);
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs > 0 && rem > 0) return `${hrs}h ${rem}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

function getDaysLeft(dateStr: string): number {
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3) return 0;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  target.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export default function PublicProfileClient({
  username,
}: {
  username: string;
}) {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<PublicStudyProfilePayload | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data, error } = await supabase.rpc(
          "get_public_study_profile",
          { target_username: username }
        );
        if (!active) return;
        if (error || !data || typeof data !== "object") {
          setProfile({ found: false });
        } else {
          setProfile(data as PublicStudyProfilePayload);
        }
      } catch {
        if (active) setProfile({ found: false });
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [username]);

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
        <div className="h-64 animate-pulse rounded-3xl border border-white/[0.08] bg-[#111113]" />
      </main>
    );
  }

  if (!profile || !profile.found || !profile.username) {
    return (
      <main className="mx-auto w-full max-w-xl px-4 py-16 text-center sm:px-6">
        <div className="rounded-3xl border border-white/[0.08] bg-[#111113] p-8">
          <p className="text-3xl" aria-hidden="true">
            🔒
          </p>
          <h1 className="mt-3 text-xl font-bold text-white">
            Profile Unavailable
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-white/60 sm:text-sm">
            @{username.replace(/^@+/, "")} doesn&apos;t have a public StudyTracker profile yet, or their profile is set to private.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              href="/register"
              className="rounded-xl bg-emerald-400 px-5 py-2.5 text-xs font-bold text-black transition hover:bg-emerald-300"
            >
              Join StudyTracker Free
            </Link>
            <Link
              href="/login"
              className="rounded-xl border border-white/15 px-4 py-2.5 text-xs font-semibold text-white/80 hover:text-white"
            >
              Sign In
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const effectBundle = parseProfileEffectBundle(profile.profile_effect);
  const resolvedEffectId =
    effectBundle.effectPref !== "none" && effectBundle.effectPref !== "auto"
      ? effectBundle.effectPref
      : null;
  const activeNameplate = getNameplateEffectById(
    resolveDisplayNameplateFromProfileEffect(profile.profile_effect)
  );
  const exams = Array.isArray(profile.upcoming_exams)
    ? profile.upcoming_exams
    : [];

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="relative overflow-hidden rounded-3xl border border-white/12 bg-[#111113] p-6 sm:p-8">
        <ProfileEffectOverlay effectId={resolvedEffectId} />

        <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <UserAvatar
              name={profile.username}
              avatarUrl={profile.avatar_url ?? null}
              size="lg"
              effectId={resolvedEffectId}
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight text-white">
                  @{profile.username}
                </h1>
                {(() => {
                  const badge = formatCountryBadge(profile.country_code);
                  return badge ? (
                    <span
                      title={`Location: ${badge.name}`}
                      className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-white/80"
                    >
                      <span aria-hidden="true">{badge.flag}</span>
                      <span>{badge.name}</span>
                    </span>
                  ) : null;
                })()}
                {resolvedEffectId && (
                  <ProfileEffectPill effectId={resolvedEffectId} />
                )}
                {profile.is_studying_now &&
                  profile.studying_subject &&
                  (isLiveBreakStatus(profile.studying_subject) ? (() => {
                    const brk = parseLiveBreakStatus(profile.studying_subject);
                    return (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/40 bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-blue-200">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-blue-400" />
                      {brk.emoji} {brk.label}
                    </span>
                    );
                  })() : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                      Studying {profile.studying_subject}
                    </span>
                  ))}
                <NowPlayingPill
                  nowPlaying={profile.now_playing}
                  shareListening={true}
                  compact
                />
              </div>
              {profile.profile_quote && (
                <p className="mt-1.5 max-w-md text-xs italic text-white/75 sm:text-sm">
                  &ldquo;{profile.profile_quote}&rdquo;
                </p>
              )}
              <p className="mt-1 text-[11px] text-white/45">
                Daily goal: {formatHoursMinutes((profile.daily_goal_minutes || 120) * 60)} / day
              </p>
              {activeNameplate && (
                <div
                  className={`relative mt-2.5 flex max-w-xs items-center gap-2 overflow-hidden rounded-xl border bg-[#09090b] px-3 py-1.5 ${getNameplateBorderClass(activeNameplate.id)}`}
                >
                  <NameplateEffect
                    effectId={activeNameplate.id}
                    variant="tile"
                  />
                  <span className="relative z-10 shrink-0 text-sm">
                    {activeNameplate.icon}
                  </span>
                  <span className="relative z-10 truncate text-xs font-bold text-white">
                    {activeNameplate.name}
                  </span>
                  <span
                    className={`relative z-10 shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${activeNameplate.badgeClass}`}
                  >
                    {activeNameplate.isMythic
                      ? "👑 Mythic"
                      : `Tier ${activeNameplate.tier}`}
                  </span>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (typeof window !== "undefined" && navigator.clipboard) {
                void navigator.clipboard.writeText(window.location.href);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }
            }}
            className="h-9 rounded-xl border border-white/15 bg-[#09090b] px-3.5 text-xs font-semibold text-white/85 transition hover:border-white/30 hover:text-white"
          >
            {copied ? "Copied ✓" : "Copy Link"}
          </button>
        </div>

        <div className="relative z-10 mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-white/[0.08] bg-[#09090b]/85 p-3.5">
            <p className="text-[11px] text-white/50">Current Streak</p>
            <p className="mt-1 text-xl font-bold text-white tabular-nums">
              {profile.current_streak || 0}d 🔥
            </p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#09090b]/85 p-3.5">
            <p className="text-[11px] text-white/50">This Week</p>
            <p className="mt-1 text-xl font-bold text-white tabular-nums">
              {formatHoursMinutes(profile.week_study_seconds || 0)}
            </p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#09090b]/85 p-3.5">
            <p className="text-[11px] text-white/50">Total Logged</p>
            <p className="mt-1 text-xl font-bold text-white tabular-nums">
              {formatHoursMinutes(profile.total_study_seconds || 0)}
            </p>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#09090b]/85 p-3.5">
            <p className="text-[11px] text-white/50">Days Studied</p>
            <p className="mt-1 text-xl font-bold text-white tabular-nums">
              {profile.days_studied || 0}
            </p>
          </div>
        </div>

        {exams.length > 0 && (
          <div className="relative z-10 mt-5 rounded-2xl border border-white/[0.08] bg-[#09090b]/80 p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-white/55">
              Upcoming Exam Countdowns
            </h2>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
              {exams.slice(0, 4).map((ex, idx) => {
                const daysLeft = getDaysLeft(ex.exam_date);
                return (
                  <div
                    key={`${ex.title}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#111113] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-white">
                        {ex.title}
                      </p>
                      <p className="truncate text-[11px] text-white/45">
                        {ex.subject || "General"} &middot; {ex.exam_date}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-200 tabular-nums">
                      {daysLeft <= 0 ? "Today" : `${daysLeft}d`}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <section className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-emerald-500/15 via-[#111113] to-[#111113] p-5">
        <div>
          <p className="text-sm font-bold text-white">
            Study alongside @{profile.username}
          </p>
          <p className="mt-0.5 text-xs text-white/60">
            Track exam hours, lock distracting sites, and compete on daily leaderboards — free 1-month Pro trial included.
          </p>
        </div>
        <Link
          href="/register"
          className="inline-flex h-10 shrink-0 items-center rounded-xl bg-emerald-400 px-5 text-xs font-bold text-black transition hover:bg-emerald-300"
        >
          Join StudyTracker &rarr;
        </Link>
      </section>
    </main>
  );
}
