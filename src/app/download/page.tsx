"use client";

import { Capacitor } from "@capacitor/core";
import Link from "next/link";
import { useEffect, useState } from "react";
import MusicNameplateEffect, {
  getMusicAvatarRingClass,
  getMusicNameplateBorderClass,
} from "@/components/music-nameplate-effect";
import { useNotifications } from "@/components/notification-provider";
import { ProBadge } from "@/components/pro-gate-badge";
import SiteFooter from "@/components/site-footer";
import {
  ANDROID_BETA_CLICKED_STEPS_KEY,
  ANDROID_BETA_MODAL_STORAGE_KEY,
  ANDROID_BETA_STEPS,
  APP_NAV_GLOW_CLICKED_KEY,
  isBetaStepUnlocked,
  parseClickedBetaSteps,
} from "@/lib/android-beta-modal";
import {
  CURRENT_APP_VERSION,
  IS_PLAY_STORE_BUILD,
  PLAY_STORE_URL,
} from "@/lib/app-version";
import {
  detectIosInAppBrowser,
  openIosInstallPrompt,
} from "@/lib/ios-pwa";
import type { NowPlayingSource } from "@/lib/now-playing-math";

type PlatformTabId = "android" | "ios" | "pc" | "extension";

const PLATFORM_TABS: Array<{ id: PlatformTabId; label: string; emoji: string }> = [
  { id: "android", label: "Android", emoji: "🤖" },
  { id: "ios", label: "iPhone & iPad", emoji: "🍎" },
  { id: "pc", label: "Windows PC", emoji: "🖥️" },
  { id: "extension", label: "Browser Extension", emoji: "🧩" },
];

const MUSIC_EFFECT_PREVIEWS: Array<{
  source: NowPlayingSource;
  platform: string;
  shortLabel: string;
  track: string;
  artist: string;
  accentColor: string;
  caption: string;
  pillBorder: string;
}> = [
  {
    source: "spotify",
    platform: "Spotify",
    shortLabel: "SPOTIFY",
    track: "Midnight City",
    artist: "M83",
    accentColor: "#1DB954",
    caption: "Emerald acoustic ripples & floating motes",
    pillBorder: "rgba(29, 185, 84, 0.45)",
  },
  {
    source: "youtube_music",
    platform: "YouTube Music",
    shortLabel: "YT MUSIC",
    track: "Lofi Study Beats",
    artist: "ChilledCow",
    accentColor: "#FF4D6D",
    caption: "Crimson flame aura & rising ruby embers",
    pillBorder: "rgba(255, 0, 51, 0.45)",
  },
  {
    source: "soundcloud",
    platform: "SoundCloud",
    shortLabel: "SOUNDCLOUD",
    track: "Deep Focus Mix",
    artist: "StudyVibes",
    accentColor: "#FF7733",
    caption: "Sunset orange wave ribbons & amber stardust",
    pillBorder: "rgba(255, 85, 0, 0.45)",
  },
];

function resolvePlatformFromHash(hash: string): PlatformTabId | null {
  switch (hash.toLowerCase()) {
    case "#android-app":
      return "android";
    case "#ios-app":
      return "ios";
    case "#pc-app":
      return "pc";
    case "#extension":
      return "extension";
    default:
      return null;
  }
}

export default function DownloadPage() {
  const { toast, availableUpdate, checkForAppUpdate } = useNotifications();
  const [isNativeApp, setIsNativeApp] = useState(false);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [inAppBrowserName, setInAppBrowserName] = useState<string | null>(null);
  const [selectedPlatform, setSelectedPlatform] =
    useState<PlatformTabId>("android");
  const [clickedBetaSteps, setClickedBetaSteps] = useState<Set<number>>(
    () => new Set()
  );
  const [betaCompleted, setBetaCompleted] = useState(false);

  useEffect(() => {
    const detectPlatform = async () => {
      await Promise.resolve();
      setIsNativeApp(Capacitor.isNativePlatform());
      if (typeof window !== "undefined") {
        const inApp = detectIosInAppBrowser(window.navigator.userAgent || "");
        setInAppBrowserName(inApp.isInApp ? inApp.appName : null);
        const fromHash = resolvePlatformFromHash(window.location.hash);
        if (fromHash) {
          setSelectedPlatform(fromHash);
        }
        try {
          window.localStorage.setItem(APP_NAV_GLOW_CLICKED_KEY, "1");
          const savedSteps = parseClickedBetaSteps(
            window.localStorage.getItem(ANDROID_BETA_CLICKED_STEPS_KEY)
          );
          if (savedSteps.length > 0) {
            setClickedBetaSteps(new Set(savedSteps));
          }
          if (
            window.localStorage.getItem(ANDROID_BETA_MODAL_STORAGE_KEY) ===
            "completed"
          ) {
            setBetaCompleted(true);
          }
        } catch {
          // Ignore storage errors
        }
      }
    };
    void detectPlatform();

    const handleHashChange = () => {
      if (typeof window === "undefined") return;
      const fromHash = resolvePlatformFromHash(window.location.hash);
      if (fromHash) {
        setSelectedPlatform(fromHash);
      }
    };

    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  const jumpToSetup = (tab: PlatformTabId) => {
    setSelectedPlatform(tab);
    if (typeof document !== "undefined") {
      document
        .getElementById("setup-guide")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleCopyDownloadLink = async () => {
    try {
      const url =
        typeof window !== "undefined" &&
        window.location.origin.startsWith("http") &&
        !window.location.origin.includes("localhost")
          ? `${window.location.origin}/download`
          : "https://studyingtracker.com/download";

      await navigator.clipboard.writeText(url);
      toast.success("Download link copied!", "Send it to your friends.");
    } catch {
      toast.error("Could not copy link");
    }
  };

  const handleManualUpdateCheck = async () => {
    if (isCheckingUpdate) return;
    setIsCheckingUpdate(true);
    await checkForAppUpdate({ manual: true });
    setIsCheckingUpdate(false);
  };

  const handleBetaStepClick = (stepNumber: 1 | 2 | 3) => {
    setClickedBetaSteps((prev) => {
      const next = new Set(prev);
      next.add(stepNumber);
      try {
        window.localStorage.setItem(
          ANDROID_BETA_CLICKED_STEPS_KEY,
          JSON.stringify(Array.from(next).sort((a, b) => a - b))
        );
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const handleCompleteBetaSteps = () => {
    setBetaCompleted(true);
    try {
      window.localStorage.setItem(ANDROID_BETA_MODAL_STORAGE_KEY, "completed");
    } catch {
      // Ignore storage quota errors
    }
    toast.success(
      "You're in the Beta! 🎉",
      "Keep the app installed for 14 days to lock in free lifetime Pro access."
    );
  };

  const displayVersion = availableUpdate?.version ?? CURRENT_APP_VERSION;

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-5 sm:px-6 sm:py-10">
        {/* SECTION 1: COMPACT HEADER + NATIVE APP STATUS */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-6">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div className="flex items-start gap-3.5 sm:items-center sm:gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/playstore-icon-512.png"
                alt="StudyTracker App Icon"
                className="h-14 w-14 shrink-0 rounded-2xl border border-white/12 object-cover shadow-xl sm:h-16 sm:w-16"
              />

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                    All Platforms
                  </span>
                  <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-mono text-white/65">
                    v{displayVersion}
                  </span>
                  <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-white/60">
                    Cloud Synced
                  </span>
                </div>

                <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                  StudyTracker Apps
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-white/60 sm:text-sm">
                  See every StudyTracker app side by side — Android, iPhone,
                  Windows PC, and the Browser Extension with live music sharing.
                </p>
              </div>
            </div>

            {!isNativeApp && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyDownloadLink}
                  className="h-9 rounded-xl border border-white/15 bg-white/[0.03] px-3.5 text-xs font-medium text-white/85 transition hover:bg-white/[0.06]"
                >
                  Copy Share Link
                </button>
                <Link
                  href="/timer"
                  className="inline-flex h-9 items-center rounded-xl border border-white/10 px-3 text-xs font-medium text-white/65 transition hover:border-white/25 hover:text-white"
                >
                  Use in Browser &rarr;
                </Link>
              </div>
            )}
          </div>

          {isNativeApp &&
            (IS_PLAY_STORE_BUILD ? (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-4">
                <div>
                  <p className="text-xs font-semibold text-emerald-300 sm:text-sm">
                    You&apos;re using StudyTracker v{CURRENT_APP_VERSION} ✓
                  </p>
                  <p className="mt-0.5 text-xs text-white/70">
                    Updates are delivered automatically through Google Play.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={PLAY_STORE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center rounded-xl border border-white/15 bg-[#09090b] px-3.5 text-xs font-semibold text-white/85 transition hover:border-white/30 hover:text-white"
                  >
                    Open on Google Play
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyDownloadLink}
                    className="h-9 rounded-xl bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90"
                  >
                    Copy Link for a Friend
                  </button>
                </div>
              </div>
            ) : availableUpdate ? (
              <div className="mt-5 rounded-xl border border-sky-400/35 bg-sky-500/10 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-sky-400/35 bg-sky-400/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-200">
                    Update Available
                  </span>
                  <span className="font-mono text-xs text-sky-200">
                    v{CURRENT_APP_VERSION} &rarr; v{availableUpdate.version}
                  </span>
                </div>
                <p className="mt-1.5 text-xs font-semibold text-white sm:text-sm">
                  A newer version of StudyTracker is ready to install!
                </p>
                {availableUpdate.notes && (
                  <p className="mt-1 text-xs leading-relaxed text-white/75">
                    {availableUpdate.notes}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <a
                    href={availableUpdate.apkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center justify-center rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90"
                  >
                    Download &amp; Install Update
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyDownloadLink}
                    className="h-9 rounded-xl border border-white/15 bg-[#09090b] px-3.5 text-xs font-medium text-white/85 transition hover:border-white/30 hover:text-white"
                  >
                    Copy Link for a Friend
                  </button>
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-amber-200/85">
                  Updating from a much older build? If Android shows{" "}
                  <strong>&ldquo;App not installed&rdquo;</strong>, uninstall the
                  old app once and install the new APK (your cloud data stays
                  safe).
                </p>
              </div>
            ) : (
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-4">
                <div>
                  <p className="text-xs font-semibold text-emerald-300 sm:text-sm">
                    You&apos;re using StudyTracker v{CURRENT_APP_VERSION} ✓
                  </p>
                  <p className="mt-0.5 text-xs text-white/70">
                    We&apos;ll notify you automatically whenever a new app update
                    is released.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isCheckingUpdate}
                    onClick={handleManualUpdateCheck}
                    className="h-9 rounded-xl border border-white/15 bg-[#09090b] px-3.5 text-xs font-semibold text-white/85 transition hover:border-white/30 hover:text-white disabled:opacity-50"
                  >
                    {isCheckingUpdate ? "Checking..." : "Check for Updates"}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyDownloadLink}
                    className="h-9 rounded-xl bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90"
                  >
                    Copy Link for a Friend
                  </button>
                </div>
              </div>
            ))}
        </section>

        {/* SECTION 1.5: GLOWING GOOGLE PLAY CLOSED BETA (3 SEQUENTIAL STEPS) */}
        {!isNativeApp && (
          <section
            id="play-beta"
            className={`mt-4 scroll-mt-20 rounded-2xl border p-5 sm:p-6 transition ${
              betaCompleted
                ? "border-emerald-500/35 bg-gradient-to-br from-emerald-500/[0.08] via-[#111113] to-[#111113]"
                : "st-play-beta-glow border-emerald-400/55 bg-gradient-to-br from-emerald-500/[0.11] via-[#111113] to-amber-500/[0.07]"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                    {!betaCompleted && (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-300"
                      />
                    )}
                    Google Play Closed Beta
                  </span>
                  <span className="rounded-full border border-amber-300/45 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">
                    ✨ Free Lifetime Pro After Launch
                  </span>
                </div>

                <h2 className="mt-2.5 text-lg font-bold tracking-tight text-white sm:text-xl">
                  Become a Tester &amp; Get StudyTracker Free for Life
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-white/70 sm:text-sm">
                  Complete these <strong>3 steps in order</strong> using the{" "}
                  <strong>same Google account</strong> as your Android phone.
                  Keep the app installed for 14 days to lock in{" "}
                  <strong className="text-emerald-300">
                    free lifetime Pro access
                  </strong>{" "}
                  when it goes live on Google Play.
                </p>
              </div>

              <span className="shrink-0 rounded-full border border-white/12 bg-[#09090b] px-3 py-1 font-mono text-[11px] font-semibold text-white/80 tabular-nums">
                {clickedBetaSteps.size} / 3 steps
              </span>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
              {ANDROID_BETA_STEPS.map((step) => {
                const unlocked = isBetaStepUnlocked(
                  step.stepNumber,
                  clickedBetaSteps
                );
                const done = clickedBetaSteps.has(step.stepNumber);
                const isCurrent = unlocked && !done && !betaCompleted;

                return (
                  <div
                    key={step.stepNumber}
                    className={`flex flex-col justify-between rounded-xl border p-3.5 transition ${
                      done
                        ? "border-emerald-400/45 bg-emerald-500/[0.08]"
                        : isCurrent
                          ? "st-app-nav-glow border-emerald-400/60 bg-[#09090b]"
                          : "border-white/[0.08] bg-[#09090b]/70 opacity-60"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                            done
                              ? "bg-emerald-400 text-black"
                              : isCurrent
                                ? "bg-white text-black"
                                : "bg-white/10 text-white/45"
                          }`}
                        >
                          {done ? "✓" : step.stepNumber}
                        </span>
                        <span
                          className={`text-[10px] font-semibold uppercase tracking-wide ${
                            done
                              ? "text-emerald-300"
                              : isCurrent
                                ? "text-amber-200"
                                : "text-white/40"
                          }`}
                        >
                          {done
                            ? "Completed"
                            : isCurrent
                              ? "Next Step"
                              : `Locked · Do Step ${step.stepNumber - 1}`}
                        </span>
                      </div>

                      <h3 className="mt-2.5 text-sm font-bold text-white">
                        {step.title}
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-white/60">
                        {step.hint}
                      </p>
                    </div>

                    <div className="mt-3.5">
                      {unlocked ? (
                        <a
                          href={step.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => handleBetaStepClick(step.stepNumber)}
                          className={`inline-flex h-9 w-full items-center justify-center rounded-xl px-3 text-xs font-semibold transition ${
                            done
                              ? "border border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                              : "bg-white text-black hover:bg-white/90"
                          }`}
                        >
                          {done ? `Open Again (${step.label})` : `${step.label} ↗`}
                        </a>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="inline-flex h-9 w-full cursor-not-allowed items-center justify-center rounded-xl border border-white/10 bg-white/[0.03] px-3 text-xs font-medium text-white/40"
                        >
                          Complete Step {step.stepNumber - 1} First
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-3.5">
              <p className="text-[11px] text-white/55">
                {betaCompleted
                  ? "✓ Lifetime beta access recorded! Keep StudyTracker installed for 14 days."
                  : clickedBetaSteps.has(3)
                    ? "All 3 links opened! Confirm below to record your lifetime beta spot."
                    : "Steps unlock one by one so Google Play never shows \"Item not found\"."}
              </p>

              {betaCompleted ? (
                <span className="inline-flex h-9 items-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-200">
                  Lifetime Access Locked In ✓
                </span>
              ) : (
                <button
                  type="button"
                  disabled={!clickedBetaSteps.has(3)}
                  onClick={handleCompleteBetaSteps}
                  className="inline-flex h-9 items-center rounded-xl bg-emerald-400 px-4 text-xs font-bold text-black transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  I&apos;ve Completed All 3 Steps
                </button>
              )}
            </div>
          </section>
        )}

        {/* SECTION 2: ALL 4 APPS AT A GLANCE */}
        <section className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {/* 1. Android */}
          <article className="flex flex-col justify-between rounded-2xl border border-emerald-500/25 bg-gradient-to-b from-emerald-500/[0.06] via-[#111113] to-[#111113] p-4 transition hover:border-emerald-400/45">
            <div>
              <button
                type="button"
                onClick={() => jumpToSetup("android")}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/12 text-lg">
                  🤖
                </span>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  Free &middot; v{displayVersion}
                </span>
              </button>

              <button
                type="button"
                onClick={() => jumpToSetup("android")}
                className="mt-3 block text-left"
              >
                <h2 className="text-sm font-bold text-white">Android App</h2>
                <p className="mt-1 text-xs leading-relaxed text-white/60">
                  Focus &amp; Pomodoro timers, lock-screen notifications, strict
                  app shield &amp; Now Playing sync.
                </p>
              </button>
              <p className="mt-2 text-[10px] font-medium text-white/40">
                Android 7.0+ &middot; ~3.7 MB
              </p>
            </div>

            <div className="mt-4 flex flex-col gap-1.5">
              {!isNativeApp ? (
                <a
                  href="/StudyTracker.apk"
                  download="StudyTracker.apk"
                  onClick={() =>
                    toast.info(
                      "Downloading StudyTracker.apk...",
                      "Open the downloaded APK on your Android phone to install."
                    )
                  }
                  className="inline-flex h-9 items-center justify-center rounded-xl bg-white px-3 text-xs font-semibold text-black transition hover:bg-white/90"
                >
                  Download APK
                </a>
              ) : (
                <span className="inline-flex h-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/12 px-3 text-xs font-semibold text-emerald-300">
                  Installed ✓
                </span>
              )}
              <button
                type="button"
                onClick={() => jumpToSetup("android")}
                className="h-8 rounded-xl border border-white/10 bg-[#09090b] text-[11px] font-medium text-white/70 transition hover:border-white/25 hover:text-white"
              >
                Install Guide
              </button>
            </div>
          </article>

          {/* 2. iPhone & iPad */}
          <article className="flex flex-col justify-between rounded-2xl border border-sky-500/25 bg-gradient-to-b from-sky-500/[0.06] via-[#111113] to-[#111113] p-4 transition hover:border-sky-400/45">
            <div>
              <button
                type="button"
                onClick={() => jumpToSetup("ios")}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-sky-500/30 bg-sky-500/12 text-lg">
                  🍎
                </span>
                <span className="rounded-full border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                  Free &middot; Web App
                </span>
              </button>

              <button
                type="button"
                onClick={() => jumpToSetup("ios")}
                className="mt-3 block text-left"
              >
                <h2 className="text-sm font-bold text-white">iPhone &amp; iPad</h2>
                <p className="mt-1 text-xs leading-relaxed text-white/60">
                  Full-screen Home Screen app with offline caching, synced timers
                  &amp; iOS alerts (no App Store).
                </p>
              </button>
              <p className="mt-2 text-[10px] font-medium text-white/40">
                Safari &middot; iOS 16.4+
              </p>
            </div>

            <div className="mt-4 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={openIosInstallPrompt}
                className="inline-flex h-9 items-center justify-center rounded-xl bg-white px-3 text-xs font-semibold text-black transition hover:bg-white/90"
              >
                Show Install Banner
              </button>
              <button
                type="button"
                onClick={() => jumpToSetup("ios")}
                className="h-8 rounded-xl border border-white/10 bg-[#09090b] text-[11px] font-medium text-white/70 transition hover:border-white/25 hover:text-white"
              >
                Install Guide
              </button>
            </div>
          </article>

          {/* 3. Windows PC Guard */}
          <article className="flex flex-col justify-between rounded-2xl border border-teal-500/25 bg-gradient-to-b from-teal-500/[0.06] via-[#111113] to-[#111113] p-4 transition hover:border-teal-400/45">
            <div>
              <button
                type="button"
                onClick={() => jumpToSetup("pc")}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-teal-500/30 bg-teal-500/12 text-lg">
                  🖥️
                </span>
                <ProBadge size="xs" />
              </button>

              <button
                type="button"
                onClick={() => jumpToSetup("pc")}
                className="mt-3 block text-left"
              >
                <h2 className="text-sm font-bold text-white">Windows PC Guard</h2>
                <p className="mt-1 text-xs leading-relaxed text-white/60">
                  Tracks Steam/games, movies &amp; browsers all day. Strict
                  Shield auto-minimizes distractions.
                </p>
              </button>
              <p className="mt-2 text-[10px] font-medium text-white/40">
                Windows 10 &amp; 11 &middot; Desktop
              </p>
            </div>

            <div className="mt-4 flex flex-col gap-1.5">
              <a
                href="/StudyTracker-PC-Guard.zip"
                download="StudyTracker-PC-Guard.zip"
                onClick={() =>
                  toast.info(
                    "Downloading StudyTracker-PC-Guard.zip...",
                    "Extract the folder and double-click StudyTracker-PC-Guard.exe."
                  )
                }
                className="inline-flex h-9 items-center justify-center rounded-xl bg-white px-3 text-xs font-semibold text-black transition hover:bg-white/90"
              >
                Download .zip
              </a>
              <button
                type="button"
                onClick={() => jumpToSetup("pc")}
                className="h-8 rounded-xl border border-white/10 bg-[#09090b] text-[11px] font-medium text-white/70 transition hover:border-white/25 hover:text-white"
              >
                Install Guide
              </button>
            </div>
          </article>

          {/* 4. Browser Extension */}
          <article className="flex flex-col justify-between rounded-2xl border border-violet-500/30 bg-gradient-to-b from-violet-500/[0.08] via-[#111113] to-[#111113] p-4 transition hover:border-violet-400/50">
            <div>
              <button
                type="button"
                onClick={() => jumpToSetup("extension")}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-violet-500/30 bg-violet-500/12 text-lg">
                  🧩
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-[#09090b]/80 px-2 py-0.5 text-[10px] font-semibold text-white/75">
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-[#1DB954]"
                  />
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-[#FF0033]"
                  />
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-[#FF5500]"
                  />
                  <span>Music</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => jumpToSetup("extension")}
                className="mt-3 block text-left"
              >
                <h2 className="text-sm font-bold text-white">
                  Browser Extension v2.0
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-white/60">
                  Mini timer, live badge, YouTube Study Mode,{" "}
                  <strong>Listening to</strong> music sharing, Clean Desk tabs
                  &amp; Screen Time Guard.
                </p>
              </button>
              <p className="mt-2 text-[10px] font-medium text-white/40">
                Chrome &middot; Edge &middot; Brave
              </p>
            </div>

            <div className="mt-4 flex flex-col gap-1.5">
              <a
                href="/StudyTracker-Extension.zip"
                download="StudyTracker-Extension.zip"
                onClick={() =>
                  toast.info(
                    "Downloading StudyTracker-Extension.zip...",
                    "Unzip it, then load unpacked in chrome://extensions."
                  )
                }
                className="inline-flex h-9 items-center justify-center rounded-xl bg-white px-3 text-xs font-semibold text-black transition hover:bg-white/90"
              >
                Download .zip
              </a>
              <button
                type="button"
                onClick={() => jumpToSetup("extension")}
                className="h-8 rounded-xl border border-white/10 bg-[#09090b] text-[11px] font-medium text-white/70 transition hover:border-white/25 hover:text-white"
              >
                Install Guide
              </button>
            </div>
          </article>
        </section>

        {/* SECTION 3: BROWSER EXTENSION SPOTLIGHT & 3 LIVE MUSIC EFFECTS */}
        <section
          id="extension"
          className="mt-5 scroll-mt-20 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-sky-300">
                  Browser Extension v2.0 &middot; PC &amp; Mac
                </span>
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-white/60">
                  Chrome &middot; Edge &middot; Brave
                </span>
              </div>

              <h2 className="mt-2.5 text-lg font-bold tracking-tight sm:text-xl">
                Full Focus Suite &amp; Live &ldquo;Listening to&rdquo; Music
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-white/60 sm:text-sm">
                Everything students need in one lightweight extension — live
                timer controls, YouTube Study Mode, music status, friends board,
                Clean Desk tab parking, and 1-click Course Hub saving.
              </p>
            </div>

            <a
              href="/StudyTracker-Extension.zip"
              download="StudyTracker-Extension.zip"
              onClick={() =>
                toast.info(
                  "Downloading StudyTracker-Extension.zip...",
                  "Unzip it, then load unpacked in chrome://extensions."
                )
              }
              className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90 sm:text-sm"
            >
              Download Extension v2.0 (.zip)
            </a>
          </div>

          {/* 6 Core Extension Capabilities */}
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl border border-emerald-500/20 bg-[#09090b] p-3.5">
              <p className="text-xs font-semibold text-white">
                ⏱️ Mini Timer &amp; Live Badge
              </p>
              <p className="mt-1 text-xs leading-relaxed text-white/60">
                Pick a subject and Start, Pause, or Finish Stopwatch / Pomodoro
                blocks from any tab, with a live elapsed badge on your toolbar.
              </p>
            </div>

            <div className="rounded-xl border border-rose-500/20 bg-[#09090b] p-3.5">
              <p className="text-xs font-semibold text-white">
                🎯 YouTube Study Mode
              </p>
              <p className="mt-1 text-xs leading-relaxed text-white/60">
                Keep watching lectures while automatically hiding Shorts, the
                Home feed, recommended sidebar, end-screens, and comments.
              </p>
            </div>

            <div className="rounded-xl border border-emerald-500/20 bg-[#09090b] p-3.5">
              <p className="text-xs font-semibold text-white">
                🎵 Live &ldquo;Listening to&rdquo; Music
              </p>
              <p className="mt-1 text-xs leading-relaxed text-white/60">
                Auto-detects active tracks from <strong>Spotify</strong>,{" "}
                <strong>YouTube Music</strong>, and <strong>SoundCloud</strong>{" "}
                and displays a live pill to friends (auto-hides when paused).
              </p>
            </div>

            <div className="rounded-xl border border-violet-500/20 bg-[#09090b] p-3.5">
              <p className="text-xs font-semibold text-white">
                👥 Live Friends Studying Now
              </p>
              <p className="mt-1 text-xs leading-relaxed text-white/60">
                See which friends are studying right now, their elapsed time,
                break status, and live music right inside the popup.
              </p>
            </div>

            <div className="rounded-xl border border-amber-500/20 bg-[#09090b] p-3.5">
              <p className="text-xs font-semibold text-white">
                🧹 Clean Desk &amp; Idle Auto-Pause
              </p>
              <p className="mt-1 text-xs leading-relaxed text-white/60">
                Park distracting tabs on session start and restore them later.
                Auto-pauses when idle and nudges you on Notion, Docs &amp; PDFs.
              </p>
            </div>

            <div className="rounded-xl border border-sky-500/20 bg-[#09090b] p-3.5">
              <p className="text-xs font-semibold text-white">
                📚 Course Hub Saver &amp; Site Guard
              </p>
              <p className="mt-1 text-xs leading-relaxed text-white/60">
                Save any useful link directly to Course Hub in 1 click, plus
                Pro Screen Time Guard &amp; Strict Site Blocking.
              </p>
            </div>
          </div>

          {/* 3 Live Animated Pro Music Effects */}
          <div className="mt-5 border-t border-white/[0.08] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-white">
                  3 Unique Music Nameplate Effects
                </h3>
                <ProBadge size="xs" />
              </div>
              <span className="text-[11px] text-white/45">
                Live preview &middot; appears automatically when listening
              </span>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
              {MUSIC_EFFECT_PREVIEWS.map((item) => (
                <div
                  key={item.source}
                  className="flex flex-col gap-1.5"
                >
                  <div
                    style={{ backgroundColor: "#0e0e11" }}
                    className={`st-keep-dark relative overflow-hidden rounded-2xl border p-3.5 shadow-lg ${getMusicNameplateBorderClass(item.source)}`}
                  >
                    <MusicNameplateEffect
                      source={item.source}
                      variant="tile"
                      alwaysShow
                    />

                    <div className="relative z-10 flex items-center gap-2.5">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-xs font-bold text-white ${getMusicAvatarRingClass(item.source)}`}
                      >
                        Y
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-bold text-white">
                            @you
                          </span>
                          <span className="rounded-full border border-amber-300/45 bg-amber-400/20 px-1.5 py-0.25 text-[8px] font-bold uppercase tracking-wider text-amber-200">
                            PRO
                          </span>
                        </div>
                        <p className="truncate text-[10px] text-white/60">
                          ● Studying Deep Work
                        </p>
                      </div>
                    </div>

                    <div
                      className="relative z-10 mt-3 inline-flex max-w-full items-center gap-1.5 rounded-full border bg-black/55 px-2.5 py-1 text-[10px]"
                      style={{ borderColor: item.pillBorder }}
                    >
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full"
                        style={{ backgroundColor: item.accentColor }}
                      />
                      <span className="truncate text-white/85">
                        🎵 <strong className="font-semibold text-white">{item.track}</strong>{" "}
                        &middot; {item.artist}
                      </span>
                      <span
                        className="shrink-0 rounded-full border border-white/12 bg-black/50 px-1.5 py-0.25 text-[8px] font-bold uppercase tracking-wide"
                        style={{ color: item.accentColor }}
                      >
                        {item.shortLabel}
                      </span>
                    </div>
                  </div>

                  <p className="px-1 text-[11px] text-white/55">
                    <strong className="font-semibold text-white/85">
                      {item.platform}:
                    </strong>{" "}
                    {item.caption}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 4: INTERACTIVE PLATFORM SETUP GUIDE */}
        <section
          id="setup-guide"
          className="relative mt-5 scroll-mt-20 rounded-2xl border border-white/[0.08] bg-[#111113] p-5 sm:p-6"
        >
          <span id="android-app" aria-hidden="true" className="absolute -top-20" />
          <span id="ios-app" aria-hidden="true" className="absolute -top-20" />
          <span id="pc-app" aria-hidden="true" className="absolute -top-20" />

          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
            <div>
              <h2 className="text-base font-bold text-white sm:text-lg">
                Setup &amp; Install Guide
              </h2>
              <p className="mt-0.5 text-xs text-white/50">
                Choose a platform to view step-by-step instructions.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 rounded-xl border border-white/[0.08] bg-[#09090b] p-1">
              {PLATFORM_TABS.map((tab) => {
                const active = selectedPlatform === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSelectedPlatform(tab.id)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition ${
                      active
                        ? "bg-white text-black shadow-sm"
                        : "text-white/60 hover:text-white"
                    }`}
                  >
                    <span aria-hidden="true">{tab.emoji}</span>
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {selectedPlatform === "android" && (
            <div className="mt-4">
              {IS_PLAY_STORE_BUILD && isNativeApp ? (
                <p className="text-xs leading-relaxed text-white/75 sm:text-sm">
                  You installed StudyTracker from Google Play — updates happen
                  automatically.
                </p>
              ) : (
                <>
                  <ol className="space-y-2.5 text-xs leading-relaxed text-white/75 sm:text-sm">
                    <li className="flex gap-3">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/12 text-[11px] font-bold text-white">
                        1
                      </span>
                      <span>
                        Tap <strong>Download APK</strong> on the Android card
                        above to save <code>StudyTracker.apk</code> to your
                        phone.
                      </span>
                    </li>

                    <li className="flex gap-3">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/12 text-[11px] font-bold text-white">
                        2
                      </span>
                      <span>
                        Open the downloaded file. If prompted by Android, enable{" "}
                        <strong>Allow from this source</strong> (and if Play
                        Protect asks, tap{" "}
                        <strong>More details &rarr; Install anyway</strong>).
                      </span>
                    </li>

                    <li className="flex gap-3">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/12 text-[11px] font-bold text-white">
                        3
                      </span>
                      <span>
                        Sign in with your StudyTracker account and enable
                        notifications &amp; Now Playing access under{" "}
                        <strong>Settings</strong>!
                      </span>
                    </li>
                  </ol>

                  <div className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/[0.07] p-3.5 text-xs leading-relaxed text-amber-100/85">
                    <p className="font-semibold text-amber-200">
                      Seeing &ldquo;App not installed&rdquo;?
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-white/75">
                      <li>
                        <strong>Updating from an older version:</strong>{" "}
                        Uninstall your previous StudyTracker app first (all your
                        study history, subjects, and streaks stay safely saved
                        to your account), then tap <code>StudyTracker.apk</code>{" "}
                        again. Future updates install directly without
                        uninstalling.
                      </li>
                      <li>
                        <strong>Samsung phones:</strong> Temporarily turn off{" "}
                        <strong>
                          Settings &rarr; Security and privacy &rarr; Auto
                          Blocker
                        </strong>{" "}
                        and allow <strong>Install unknown apps</strong> for
                        Chrome or My Files.
                      </li>
                    </ul>
                  </div>
                </>
              )}
            </div>
          )}

          {selectedPlatform === "ios" && (
            <div className="mt-4">
              {inAppBrowserName && (
                <p className="mb-3.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                  Opened inside <strong>{inAppBrowserName}</strong>: tap the{" "}
                  <strong>•••</strong> menu or Share icon and choose{" "}
                  <strong>Open in Safari</strong> first — iOS only installs Home
                  Screen apps from Safari.
                </p>
              )}

              <ol className="space-y-2.5 text-xs leading-relaxed text-white/75 sm:text-sm">
                <li className="flex gap-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/12 text-[11px] font-bold text-white">
                    1
                  </span>
                  <span>
                    Open <strong>studyingtracker.com</strong> in{" "}
                    <strong>Safari</strong> on your iPhone or iPad.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/12 text-[11px] font-bold text-white">
                    2
                  </span>
                  <span>
                    Tap the <strong>Share</strong> icon (square with upward
                    arrow) at the bottom of Safari.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/12 text-[11px] font-bold text-white">
                    3
                  </span>
                  <span>
                    Scroll down and tap <strong>Add to Home Screen</strong>,
                    then open StudyTracker from your Home Screen.
                  </span>
                </li>
              </ol>

              <button
                type="button"
                onClick={openIosInstallPrompt}
                className="mt-4 inline-flex h-9 items-center justify-center rounded-xl border border-sky-400/35 bg-sky-500/12 px-4 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/20"
              >
                Show iPhone Install Banner
              </button>
            </div>
          )}

          {selectedPlatform === "pc" && (
            <div className="mt-4">
              <ol className="space-y-2.5 text-xs leading-relaxed text-white/75 sm:text-sm">
                <li className="flex gap-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/12 text-[11px] font-bold text-white">
                    1
                  </span>
                  <span>
                    Download and extract <code>StudyTracker-PC-Guard.zip</code>,
                    then open <code>StudyTracker-PC-Guard.exe</code> (if Windows
                    SmartScreen asks, click <strong>More info</strong> &rarr;{" "}
                    <strong>Run anyway</strong>).
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/12 text-[11px] font-bold text-white">
                    2
                  </span>
                  <span>
                    Sign in once with your <strong>StudyTracker Pro</strong>{" "}
                    account to unlock PC scanning and live cloud sync.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/12 text-[11px] font-bold text-white">
                    3
                  </span>
                  <span>
                    Turn on <strong>Strict Shield</strong> to automatically
                    minimize games, movies, or YouTube whenever your Focus Timer
                    is running.
                  </span>
                </li>
              </ol>

              <a
                href="/StudyTracker-PC-Guard.zip"
                download="StudyTracker-PC-Guard.zip"
                onClick={() =>
                  toast.info(
                    "Downloading StudyTracker-PC-Guard.zip...",
                    "Extract the folder and double-click StudyTracker-PC-Guard.exe."
                  )
                }
                className="mt-4 inline-flex h-9 items-center justify-center rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90"
              >
                🖥️ Download Windows App (.zip)
              </a>
            </div>
          )}

          {selectedPlatform === "extension" && (
            <div className="mt-4">
              <ol className="space-y-2.5 text-xs leading-relaxed text-white/75 sm:text-sm">
                <li className="flex gap-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/12 text-[11px] font-bold text-white">
                    1
                  </span>
                  <span>
                    Download and extract <code>StudyTracker-Extension.zip</code>{" "}
                    to a folder on your computer.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/12 text-[11px] font-bold text-white">
                    2
                  </span>
                  <span>
                    Open <code>chrome://extensions</code> (or{" "}
                    <code>edge://extensions</code>), enable{" "}
                    <strong>Developer mode</strong> in the top-right, click{" "}
                    <strong>Load unpacked</strong>, and select the extracted
                    folder.
                  </span>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/12 text-[11px] font-bold text-white">
                    3
                  </span>
                  <span>
                    Click the StudyTracker extension icon and sign in once to
                    enable both <strong>live music status</strong> (Spotify, YT
                    Music, SoundCloud) and <strong>Screen Time Guard</strong>.
                  </span>
                </li>
              </ol>

              <a
                href="/StudyTracker-Extension.zip"
                download="StudyTracker-Extension.zip"
                onClick={() =>
                  toast.info(
                    "Downloading StudyTracker-Extension.zip...",
                    "Unzip it, then load unpacked in chrome://extensions."
                  )
                }
                className="mt-4 inline-flex h-9 items-center justify-center rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90"
              >
                Download Extension (.zip)
              </a>
            </div>
          )}
        </section>
      </main>
      {!isNativeApp && <SiteFooter />}
    </div>
  );
}
