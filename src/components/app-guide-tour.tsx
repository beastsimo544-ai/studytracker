"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  APP_GUIDE_STEPS,
  markGuideTourCompleted,
  setActiveGuideTourStep,
} from "@/lib/app-guide";
import { triggerHaptic } from "@/lib/haptics-audio";

type SpotlightRect = {
  top: number;
  left: number;
  width: number;
  height: number;
};

export default function AppGuideTour({
  stepIndex,
  userId,
  onStepChange,
  onClose,
}: {
  stepIndex: number;
  userId: string | null;
  onStepChange: (nextIndex: number) => void;
  onClose: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const step = APP_GUIDE_STEPS[stepIndex] ?? APP_GUIDE_STEPS[0];
  const [targetRect, setTargetRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState({ width: 1024, height: 768 });

  const handleFinishTour = useCallback(
    (navigateToTimer: boolean) => {
      if (userId) {
        markGuideTourCompleted(userId);
      }
      setActiveGuideTourStep(null);
      onClose();
      if (navigateToTimer) {
        router.push("/timer");
      }
    },
    [userId, onClose, router]
  );

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleFinishTour(false);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [handleFinishTour]);

  useEffect(() => {
    if (pathname !== step.route) {
      router.push(step.route);
    }
  }, [pathname, step.route, router]);

  useEffect(() => {
    let active = true;
    let pollAttempts = 0;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    let scrolledThisStep = false;

    const measure = () => {
      if (!active) return;
      setViewport({
        width: window.innerWidth,
        height: window.innerHeight,
      });

      if (pathname !== step.route) {
        setTargetRect(null);
        return;
      }

      const el = document.querySelector(step.selector);
      if (el instanceof HTMLElement) {
        if (!scrolledThisStep) {
          scrolledThisStep = true;
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const pad = 6;
          setTargetRect({
            top: Math.max(4, rect.top - pad),
            left: Math.max(4, rect.left - pad),
            width: Math.min(window.innerWidth - 8, rect.width + pad * 2),
            height: rect.height + pad * 2,
          });
          return;
        }
      }

      if (pollAttempts < 20) {
        pollAttempts += 1;
        pollTimer = setTimeout(measure, 150);
      } else {
        setTargetRect(null);
      }
    };

    const initTimer = setTimeout(measure, 120);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { passive: true });

    return () => {
      active = false;
      clearTimeout(initTimer);
      if (pollTimer) clearTimeout(pollTimer);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure);
    };
  }, [pathname, step.route, step.selector, stepIndex]);

  const cardWidth = Math.min(360, viewport.width - 24);
  let cardTop = Math.max(80, Math.round(viewport.height / 2 - 110));
  let cardLeft = Math.round((viewport.width - cardWidth) / 2);

  if (targetRect) {
    const spaceBelow = viewport.height - (targetRect.top + targetRect.height);
    if (spaceBelow >= 210) {
      cardTop = Math.min(viewport.height - 205, targetRect.top + targetRect.height + 14);
    } else if (targetRect.top >= 220) {
      cardTop = Math.max(12, targetRect.top - 195);
    } else {
      cardTop = Math.max(12, Math.min(viewport.height - 205, viewport.height - 220));
    }
    cardLeft = Math.max(
      12,
      Math.min(viewport.width - cardWidth - 12, targetRect.left)
    );
  }

  const isLast = stepIndex >= APP_GUIDE_STEPS.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`App Guide: ${step.title}`}
      className="fixed inset-0 z-[92]"
    >
      {targetRect ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-2xl border-2 border-emerald-400/80 transition-all duration-300"
          style={{
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
            boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.74)",
          }}
        />
      ) : (
        <div
          aria-hidden="true"
          className="fixed inset-0 bg-black/74 backdrop-blur-[1px]"
        />
      )}

      <div
        style={{
          top: cardTop,
          left: cardLeft,
          width: cardWidth,
        }}
        className="fixed z-[93] rounded-2xl border border-emerald-400/35 bg-[#111114] p-4 shadow-[0_24px_70px_-14px_rgba(0,0,0,0.95)] transition-all duration-300"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-200">
            {step.badge}
          </span>
          <button
            type="button"
            onClick={() => handleFinishTour(false)}
            className="text-xs text-white/50 transition hover:text-white"
          >
            Skip tour
          </button>
        </div>

        <h3 className="mt-2.5 text-sm font-bold text-white sm:text-base">
          {step.title}
        </h3>
        <p className="mt-1 text-xs leading-relaxed text-white/70">
          {step.body}
        </p>

        <div className="mt-3 flex items-center gap-1">
          {APP_GUIDE_STEPS.map((item, idx) => (
            <span
              key={item.id}
              className={`h-1 flex-1 rounded-full ${
                idx <= stepIndex ? "bg-emerald-400" : "bg-white/15"
              }`}
            />
          ))}
        </div>

        <div className="mt-3.5 flex items-center justify-between gap-2">
          {stepIndex > 0 ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                const prev = stepIndex - 1;
                setActiveGuideTourStep(prev);
                onStepChange(prev);
              }}
              className="h-8 rounded-xl border border-white/15 px-3 text-xs font-medium text-white/80 hover:text-white"
            >
              &larr; Back
            </button>
          ) : (
            <span />
          )}

          {isLast ? (
            <button
              type="button"
              onClick={() => {
                triggerHaptic("success");
                handleFinishTour(true);
              }}
              className="h-8 rounded-xl bg-emerald-400 px-3.5 text-xs font-bold text-black transition hover:bg-emerald-300"
            >
              Start Studying 🚀
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                const next = stepIndex + 1;
                setActiveGuideTourStep(next);
                onStepChange(next);
              }}
              className="h-8 rounded-xl bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90"
            >
              Next &rarr;
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
