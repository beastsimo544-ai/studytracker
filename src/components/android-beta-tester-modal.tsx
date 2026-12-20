"use client";

import { Capacitor } from "@capacitor/core";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import {
  ANDROID_BETA_MODAL_STORAGE_KEY,
  ANDROID_BETA_STEPS,
  isBetaStepUnlocked,
  shouldAutoOpenBetaModal,
  type AndroidBetaModalStatus,
} from "@/lib/android-beta-modal";
import { triggerHaptic } from "@/lib/haptics-audio";
import {
  isOnboardingModalOpen,
  ONBOARDING_STATE_CHANGED_EVENT,
} from "@/lib/onboarding-state";

const EXCLUDED_PATHS = new Set(["/login", "/register", "/reset-password"]);
const AUTO_OPEN_DELAY_MS = 1500;

let closedForThisSession = false;

function isExcludedRoute(pathname: string | null): boolean {
  if (!pathname) return false;
  const clean = pathname === "/" ? "/" : pathname.replace(/\/+$/, "");
  return EXCLUDED_PATHS.has(clean);
}

function readStoredBetaStatus(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(ANDROID_BETA_MODAL_STORAGE_KEY);
  } catch {
    return null;
  }
}

function persistBetaStatus(status: AndroidBetaModalStatus): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ANDROID_BETA_MODAL_STORAGE_KEY, status);
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

export default function AndroidBetaTesterModal() {
  const pathname = usePathname();
  const { toast } = useNotifications();

  const [open, setOpen] = useState(false);
  const [stepView, setStepView] = useState<"qualifier" | "checklist">(
    "qualifier"
  );
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(
    () => new Set()
  );

  const evaluateEligibility = useCallback(() => {
    if (closedForThisSession) return;
    if (isOnboardingModalOpen() || isExcludedRoute(pathname)) {
      setOpen(false);
      return;
    }

    const isNative = Capacitor.isNativePlatform();
    const stored = readStoredBetaStatus();
    if (shouldAutoOpenBetaModal(stored, isNative)) {
      setOpen(true);
    }
  }, [pathname]);

  useEffect(() => {
    if (closedForThisSession) return;
    if (isExcludedRoute(pathname)) {
      const closeTimer = window.setTimeout(() => {
        setOpen(false);
      }, 0);
      return () => window.clearTimeout(closeTimer);
    }

    const delayTimer = window.setTimeout(() => {
      evaluateEligibility();
    }, AUTO_OPEN_DELAY_MS);

    const onOnboardingStateChanged = () => {
      if (isOnboardingModalOpen()) {
        setOpen(false);
      } else {
        evaluateEligibility();
      }
    };

    window.addEventListener(
      ONBOARDING_STATE_CHANGED_EVENT,
      onOnboardingStateChanged
    );

    return () => {
      window.clearTimeout(delayTimer);
      window.removeEventListener(
        ONBOARDING_STATE_CHANGED_EVENT,
        onOnboardingStateChanged
      );
    };
  }, [evaluateEligibility, pathname]);

  const handleTemporaryClose = useCallback(() => {
    closedForThisSession = true;
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        handleTemporaryClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, handleTemporaryClose]);

  const handlePermanentClose = (status: AndroidBetaModalStatus) => {
    persistBetaStatus(status);
    closedForThisSession = true;
    setOpen(false);
  };

  const handleNotAndroid = () => {
    triggerHaptic("light");
    handlePermanentClose("not_android");
  };

  const handleDismissForever = () => {
    triggerHaptic("light");
    handlePermanentClose("dismissed");
  };

  const handleCompleteBeta = () => {
    triggerHaptic("success");
    handlePermanentClose("completed");
    toast.success(
      "Thank you! You're in.",
      "Keep StudyTracker installed for 14 days to lock in free lifetime Pro access."
    );
  };

  const handleStepClick = (stepNumber: 1 | 2 | 3) => {
    triggerHaptic("light");
    setCompletedSteps((prev) => {
      if (prev.has(stepNumber)) return prev;
      const next = new Set(prev);
      next.add(stepNumber);
      return next;
    });
  };

  if (!open) return null;

  const completedCount = completedSteps.size;
  const allStepsClicked = completedCount >= ANDROID_BETA_STEPS.length;

  return (
    <div
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleTemporaryClose();
        }
      }}
      style={{ animation: "st-backdrop-in 200ms ease-out forwards" }}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="android-beta-modal-title"
        style={{
          animation: "st-report-in 240ms cubic-bezier(0.16, 1, 0.3, 1) forwards",
        }}
        className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-emerald-400/30 bg-[#111113] p-5 shadow-[0_32px_90px_-18px_rgba(0,0,0,0.95)] sm:p-6"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-44 opacity-40"
          style={{
            background:
              "radial-gradient(ellipse at 50% 0%, rgba(16, 185, 129, 0.42), rgba(245, 158, 11, 0.16) 55%, transparent 80%)",
          }}
        />

        <button
          type="button"
          onClick={handleTemporaryClose}
          aria-label="Close"
          className="absolute right-4 top-4 z-20 flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.04] text-sm text-white/65 transition hover:border-white/25 hover:text-white"
        >
          &times;
        </button>

        {stepView === "qualifier" ? (
          <div className="relative z-10 text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-gradient-to-r from-emerald-500/15 via-amber-400/15 to-emerald-500/15 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-amber-200 sm:text-[11px]">
              <span aria-hidden="true">✨</span>
              <span>LIMITED BETA &bull; FREE LIFETIME ACCESS</span>
            </span>

            <div className="mx-auto mt-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-400/35 bg-emerald-500/15 shadow-[0_0_28px_rgba(16,185,129,0.28)]">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="h-7 w-7 text-emerald-300"
              >
                <rect x="6" y="2" width="12" height="20" rx="2.5" />
                <path d="M12 18h.01" />
                <path d="M9.5 6.5h5" />
              </svg>
            </div>

            <h2
              id="android-beta-modal-title"
              className="mt-4 text-xl font-bold tracking-tight text-white sm:text-2xl"
            >
              Do you have an Android phone?
            </h2>

            <p className="mx-auto mt-2.5 max-w-sm text-xs leading-relaxed text-white/65 sm:text-sm">
              Help us test our Android app before launch (takes 30 seconds) and
              unlock{" "}
              <strong className="font-semibold text-amber-300">
                free lifetime access
              </strong>{" "}
              to StudyTracker Pro.
            </p>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  setStepView("checklist");
                }}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 via-emerald-300 to-amber-300 px-4 text-sm font-bold text-black shadow-[0_12px_30px_-10px_rgba(16,185,129,0.55)] transition hover:brightness-105 active:scale-[0.99]"
              >
                <span>Yes, I use Android</span>
                <span aria-hidden="true">&rarr;</span>
              </button>

              <button
                type="button"
                onClick={handleNotAndroid}
                className="flex h-10 w-full items-center justify-center rounded-xl border border-white/12 bg-white/[0.03] px-4 text-xs font-medium text-white/70 transition hover:border-white/25 hover:bg-white/[0.06] hover:text-white sm:text-sm"
              >
                No, I don&apos;t
              </button>
            </div>
          </div>
        ) : (
          <div className="relative z-10">
            <div className="pr-8">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-gradient-to-r from-emerald-500/15 via-amber-400/15 to-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-amber-200">
                LIMITED BETA &bull; LIFETIME ACCESS
              </span>

              <h2
                id="android-beta-modal-title"
                className="mt-2.5 text-lg font-bold tracking-tight text-white sm:text-xl"
              >
                3 Quick Steps to Lock In Lifetime Access
              </h2>

              <p className="mt-1.5 text-xs leading-relaxed text-white/60 sm:text-[13px]">
                Do these right here on your browser using the same Google
                account you use on your phone:
              </p>
            </div>

            {/* Progress bar */}
            <div className="mt-4">
              <div className="flex items-center justify-between text-[11px] font-medium">
                <span className="text-white/50">Setup progress</span>
                <span
                  className={
                    allStepsClicked
                      ? "font-semibold text-emerald-300"
                      : "text-white/65 tabular-nums"
                  }
                >
                  {completedCount} / {ANDROID_BETA_STEPS.length} steps clicked
                </span>
              </div>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {ANDROID_BETA_STEPS.map((step) => {
                  const done = completedSteps.has(step.stepNumber);
                  return (
                    <div
                      key={step.stepNumber}
                      className={`h-1.5 rounded-full transition-colors duration-300 ${
                        done ? "bg-emerald-400" : "bg-white/10"
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Interactive 3-step sequential checklist */}
            <div className="mt-4 flex flex-col gap-2.5">
              {ANDROID_BETA_STEPS.map((step) => {
                const isDone = completedSteps.has(step.stepNumber);
                const isUnlocked = isBetaStepUnlocked(
                  step.stepNumber,
                  completedSteps
                );
                const isCurrent = isUnlocked && !isDone;

                return (
                  <div
                    key={step.stepNumber}
                    className={`rounded-2xl border p-3.5 transition-all duration-200 ${
                      isCurrent
                        ? "border-emerald-400/45 bg-emerald-500/[0.08] shadow-[0_0_24px_-10px_rgba(16,185,129,0.5)]"
                        : isDone
                          ? "border-emerald-400/25 bg-[#0b0b0e]"
                          : "border-white/[0.07] bg-[#09090b] opacity-50"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-colors ${
                          isDone
                            ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-300"
                            : isCurrent
                              ? "border-emerald-400 bg-emerald-400 text-black"
                              : "border-white/15 bg-white/[0.04] text-white/45"
                        }`}
                      >
                        {isDone ? (
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="h-3.5 w-3.5"
                          >
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        ) : (
                          step.stepNumber
                        )}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-white sm:text-sm">
                            {step.title}
                          </p>
                          {isDone && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                              ✓ Done
                            </span>
                          )}
                        </div>

                        <p className="mt-0.5 text-[11px] leading-snug text-white/55 sm:text-xs">
                          {step.hint}
                        </p>

                        <div className="mt-2.5">
                          {isUnlocked ? (
                            <a
                              href={step.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => handleStepClick(step.stepNumber)}
                              className={`inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition sm:w-auto ${
                                isCurrent
                                  ? "bg-white text-black hover:bg-emerald-300"
                                  : "border border-emerald-400/30 bg-emerald-500/10 text-emerald-200 hover:bg-emerald-500/20"
                              }`}
                            >
                              <span>{step.label}</span>
                              <svg
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2.2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                                className="h-3.5 w-3.5"
                              >
                                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                                <polyline points="15 3 21 3 21 9" />
                                <line x1="10" y1="14" x2="21" y2="3" />
                              </svg>
                            </a>
                          ) : (
                            <button
                              type="button"
                              disabled
                              className="inline-flex h-9 w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 text-xs font-medium text-white/40 sm:w-auto"
                            >
                              <span aria-hidden="true">🔒</span>
                              <span>
                                Complete Step {step.stepNumber - 1} first
                              </span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Footer actions */}
            <div className="mt-5 flex flex-col items-center gap-2.5 border-t border-white/[0.08] pt-4">
              <button
                type="button"
                onClick={handleCompleteBeta}
                className={`flex h-11 w-full items-center justify-center rounded-xl px-4 text-sm font-bold transition active:scale-[0.99] ${
                  allStepsClicked
                    ? "bg-gradient-to-r from-emerald-400 via-emerald-300 to-amber-300 text-black shadow-[0_12px_30px_-10px_rgba(16,185,129,0.55)] hover:brightness-105"
                    : "border border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                }`}
              >
                I&apos;ve completed all 3 steps
              </button>

              <button
                type="button"
                onClick={handleDismissForever}
                className="text-xs text-white/45 underline-offset-4 transition hover:text-white/75 hover:underline"
              >
                Maybe later / Don&apos;t show again
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
