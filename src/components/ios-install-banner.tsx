"use client";

import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";
import {
  OPEN_IOS_INSTALL_PROMPT_EVENT,
  evaluateIosInstallPrompt,
  isStandalonePwaMode,
} from "@/lib/ios-pwa";

const IOS_INSTALL_DISMISSED_KEY = "studytracker_ios_install_dismissed_v1";
const IOS_DISMISS_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000;

function wasRecentlyDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(IOS_INSTALL_DISMISSED_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && Date.now() - ts < IOS_DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

function recordDismissed(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(IOS_INSTALL_DISMISSED_KEY, String(Date.now()));
  } catch {
    // Ignore storage quota errors
  }
}

function IosShareIcon() {
  return (
    <svg
      className="inline-block h-4 w-4 shrink-0 text-sky-300"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3v12" />
      <path d="m8 7 4-4 4 4" />
      <path d="M4 13v6a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-6" />
    </svg>
  );
}

export default function IosInstallBanner() {
  const [promptState, setPromptState] = useState<{
    mode: "hidden" | "in_app_browser" | "safari_install";
    appName: string | null;
  }>({ mode: "hidden", appName: null });
  const [visible, setVisible] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let active = true;

    const evaluate = (ignoreDismiss: boolean) => {
      const nav = window.navigator;
      const result = evaluateIosInstallPrompt({
        userAgent: nav.userAgent || "",
        platform: nav.platform,
        maxTouchPoints: nav.maxTouchPoints,
        isNativeCapacitor: Capacitor.isNativePlatform(),
        isStandalone: isStandalonePwaMode(),
      });

      if (!active) return;
      if (result.mode === "hidden") {
        if (ignoreDismiss) {
          setPromptState({ mode: "safari_install", appName: null });
          setVisible(true);
        } else {
          setVisible(false);
        }
        return;
      }

      setPromptState(result);
      if (ignoreDismiss || !wasRecentlyDismissed()) {
        setVisible(true);
      }
    };

    const init = async () => {
      await Promise.resolve();
      evaluate(false);
    };

    const handleOpenRequested = () => {
      evaluate(true);
    };

    void init();
    window.addEventListener(
      OPEN_IOS_INSTALL_PROMPT_EVENT,
      handleOpenRequested
    );

    return () => {
      active = false;
      window.removeEventListener(
        OPEN_IOS_INSTALL_PROMPT_EVENT,
        handleOpenRequested
      );
    };
  }, []);

  if (!visible || promptState.mode === "hidden") {
    return null;
  }

  const handleDismiss = () => {
    recordDismissed();
    setVisible(false);
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignore clipboard errors in restricted WebViews
    }
  };

  if (promptState.mode === "in_app_browser") {
    return (
      <aside
        aria-label="Open in Safari to install StudyTracker"
        className="no-print fixed inset-x-3 bottom-[calc(4.5rem+max(0.5rem,env(safe-area-inset-bottom)))] z-[60] mx-auto max-w-md rounded-2xl border border-amber-400/35 bg-[#111114]/95 p-4 shadow-2xl backdrop-blur-xl md:bottom-5 md:left-auto md:right-5"
      >
        <div className="flex items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/apple-touch-icon.png"
            alt="StudyTracker"
            className="h-10 w-10 shrink-0 rounded-xl border border-white/15 object-cover"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-bold text-amber-200 sm:text-sm">
                {promptState.appName
                  ? `Opened inside ${promptState.appName}?`
                  : "Opened in an in-app browser?"}
              </p>
              <button
                type="button"
                aria-label="Dismiss Safari install notice"
                onClick={handleDismiss}
                className="-mr-1 -mt-1 px-1.5 py-0.5 text-base leading-none text-white/50 hover:text-white"
              >
                ×
              </button>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-white/75">
              iOS only lets you install web apps from{" "}
              <strong className="text-white">Safari</strong>. Tap the{" "}
              <strong className="text-white">•••</strong> menu or{" "}
              <strong className="text-white">Share</strong> icon and choose{" "}
              <strong className="text-amber-300">Open in Safari</strong> to add
              StudyTracker to your Home Screen free.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="h-8 rounded-lg border border-amber-400/35 bg-amber-500/15 px-3 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
              >
                {copiedLink ? "Link Copied ✓" : "Copy Link for Safari"}
              </button>
              <button
                type="button"
                onClick={handleDismiss}
                className="h-8 rounded-lg border border-white/12 px-3 text-xs text-white/65 transition hover:text-white"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Install StudyTracker on your iPhone or iPad"
      className="no-print fixed inset-x-3 bottom-[calc(4.5rem+max(0.5rem,env(safe-area-inset-bottom)))] z-[60] mx-auto max-w-md rounded-2xl border border-emerald-400/35 bg-[#111114]/95 p-4 shadow-2xl backdrop-blur-xl md:bottom-5 md:left-auto md:right-5"
    >
      <div className="flex items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/apple-touch-icon.png"
          alt="StudyTracker"
          className="h-11 w-11 shrink-0 rounded-xl border border-white/15 object-cover shadow-md"
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-white sm:text-sm">
                Install StudyTracker App
              </p>
              <p className="text-[11px] font-medium text-emerald-300">
                Free on iPhone &amp; iPad &middot; No App Store
              </p>
            </div>
            <button
              type="button"
              aria-label="Dismiss iPhone install prompt"
              onClick={handleDismiss}
              className="-mr-1 -mt-1 px-1.5 py-0.5 text-base leading-none text-white/50 hover:text-white"
            >
              ×
            </button>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-white/80">
            Tap the <strong className="text-white">Share button</strong>{" "}
            <IosShareIcon /> at the bottom of Safari, then select{" "}
            <strong className="text-emerald-300">Add to Home Screen</strong>.
          </p>
        </div>
      </div>
    </aside>
  );
}
