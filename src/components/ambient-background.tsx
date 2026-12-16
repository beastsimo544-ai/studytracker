"use client";

import { useSyncExternalStore } from "react";
import {
  AMBIENT_BACKGROUND_STORAGE_KEY,
  AMBIENT_BACKGROUND_UPDATED_EVENT,
  type AmbientBackgroundId,
  loadAmbientBackground,
} from "@/lib/ambient-background";
import { CLOUD_PREFS_HYDRATED_EVENT } from "@/lib/cloud-prefs-sync";
import { THEME_UPDATED_EVENT } from "@/lib/pro-theme";

let cachedAmbientBg: AmbientBackgroundId | null = null;
const ambientListeners = new Set<() => void>();
let ambientSubscribed = false;

function readAmbientSnapshot(): AmbientBackgroundId {
  if (typeof window === "undefined") return "off";
  if (cachedAmbientBg === null) {
    cachedAmbientBg = loadAmbientBackground();
  }
  return cachedAmbientBg;
}

function handleAmbientUpdate() {
  const next = loadAmbientBackground();
  if (cachedAmbientBg !== next) {
    cachedAmbientBg = next;
    ambientListeners.forEach((listener) => listener());
  }
}

function handleAmbientStorage(event: StorageEvent) {
  if (
    !event.key ||
    event.key === AMBIENT_BACKGROUND_STORAGE_KEY ||
    event.key === "studytracker_oled_mode_v1"
  ) {
    handleAmbientUpdate();
  }
}

function subscribeAmbient(onStoreChange: () => void) {
  if (typeof window === "undefined") {
    return () => {};
  }

  ambientListeners.add(onStoreChange);

  if (!ambientSubscribed) {
    ambientSubscribed = true;
    cachedAmbientBg = loadAmbientBackground();
    window.addEventListener(
      AMBIENT_BACKGROUND_UPDATED_EVENT,
      handleAmbientUpdate
    );
    window.addEventListener(THEME_UPDATED_EVENT, handleAmbientUpdate);
    window.addEventListener(CLOUD_PREFS_HYDRATED_EVENT, handleAmbientUpdate);
    window.addEventListener("storage", handleAmbientStorage);
  }

  return () => {
    ambientListeners.delete(onStoreChange);
    if (ambientListeners.size === 0 && ambientSubscribed) {
      ambientSubscribed = false;
      window.removeEventListener(
        AMBIENT_BACKGROUND_UPDATED_EVENT,
        handleAmbientUpdate
      );
      window.removeEventListener(THEME_UPDATED_EVENT, handleAmbientUpdate);
      window.removeEventListener(
        CLOUD_PREFS_HYDRATED_EVENT,
        handleAmbientUpdate
      );
      window.removeEventListener("storage", handleAmbientStorage);
    }
  };
}

export function useAmbientBackground(): AmbientBackgroundId {
  return useSyncExternalStore(
    subscribeAmbient,
    readAmbientSnapshot,
    () => "off" as AmbientBackgroundId
  );
}

const NEBULA_STARS = [
  { left: "7%", top: "14%", size: 2, dur: "4.6s", delay: "0s" },
  { left: "16%", top: "38%", size: 1.5, dur: "5.8s", delay: "1.1s" },
  { left: "24%", top: "20%", size: 2.5, dur: "6.4s", delay: "0.4s" },
  { left: "31%", top: "68%", size: 1.5, dur: "4.9s", delay: "2.2s" },
  { left: "38%", top: "12%", size: 2, dur: "7.1s", delay: "1.6s" },
  { left: "44%", top: "48%", size: 1.5, dur: "5.3s", delay: "0.8s" },
  { left: "52%", top: "26%", size: 2.5, dur: "6.8s", delay: "2.7s" },
  { left: "58%", top: "76%", size: 2, dur: "5.1s", delay: "1.4s" },
  { left: "64%", top: "15%", size: 1.5, dur: "6.0s", delay: "0.2s" },
  { left: "70%", top: "54%", size: 2, dur: "4.8s", delay: "2.0s" },
  { left: "76%", top: "31%", size: 2.5, dur: "7.4s", delay: "1.9s" },
  { left: "82%", top: "72%", size: 1.5, dur: "5.5s", delay: "0.6s" },
  { left: "89%", top: "18%", size: 2, dur: "6.2s", delay: "2.4s" },
  { left: "93%", top: "46%", size: 1.5, dur: "4.7s", delay: "1.2s" },
  { left: "12%", top: "82%", size: 2, dur: "6.9s", delay: "0.9s" },
  { left: "47%", top: "88%", size: 1.5, dur: "5.4s", delay: "2.9s" },
  { left: "67%", top: "86%", size: 2, dur: "6.6s", delay: "0.5s" },
  { left: "21%", top: "56%", size: 1.5, dur: "5.9s", delay: "1.7s" },
] as const;

const OCEAN_BUBBLES = [
  { left: "8%", top: "78%", size: 3, dur: "11s", delay: "0s", drift: "10px" },
  { left: "18%", top: "88%", size: 2, dur: "14s", delay: "2s", drift: "-8px" },
  { left: "27%", top: "74%", size: 2.5, dur: "12.5s", delay: "4s", drift: "12px" },
  { left: "37%", top: "90%", size: 2, dur: "15s", delay: "1s", drift: "-10px" },
  { left: "48%", top: "82%", size: 3, dur: "13s", delay: "3.5s", drift: "8px" },
  { left: "58%", top: "92%", size: 2, dur: "11.5s", delay: "5s", drift: "-12px" },
  { left: "66%", top: "76%", size: 2.5, dur: "14.5s", delay: "2.5s", drift: "9px" },
  { left: "75%", top: "86%", size: 2, dur: "12s", delay: "6s", drift: "-7px" },
  { left: "84%", top: "79%", size: 3, dur: "13.5s", delay: "1.5s", drift: "11px" },
  { left: "92%", top: "89%", size: 2, dur: "15.5s", delay: "4.5s", drift: "-9px" },
  { left: "14%", top: "62%", size: 2, dur: "13s", delay: "3s", drift: "7px" },
  { left: "61%", top: "64%", size: 2, dur: "12.2s", delay: "0.8s", drift: "-6px" },
] as const;

const EMBER_MOTES = [
  { left: "9%", top: "84%", size: 3, dur: "10.5s", delay: "0s", drift: "14px" },
  { left: "17%", top: "90%", size: 2, dur: "12s", delay: "1.8s", drift: "-10px" },
  { left: "25%", top: "78%", size: 2.5, dur: "9.8s", delay: "3.2s", drift: "12px" },
  { left: "34%", top: "88%", size: 2, dur: "13.5s", delay: "0.7s", drift: "-14px" },
  { left: "42%", top: "76%", size: 3, dur: "11s", delay: "2.6s", drift: "9px" },
  { left: "51%", top: "92%", size: 2, dur: "12.8s", delay: "4.1s", drift: "-8px" },
  { left: "59%", top: "81%", size: 2.5, dur: "10.2s", delay: "1.4s", drift: "11px" },
  { left: "68%", top: "87%", size: 2, dur: "14s", delay: "5.2s", drift: "-12px" },
  { left: "76%", top: "79%", size: 3, dur: "11.5s", delay: "2.1s", drift: "10px" },
  { left: "85%", top: "91%", size: 2, dur: "13s", delay: "3.8s", drift: "-11px" },
  { left: "91%", top: "82%", size: 2.5, dur: "10.8s", delay: "0.9s", drift: "8px" },
  { left: "29%", top: "64%", size: 2, dur: "12.2s", delay: "4.6s", drift: "-9px" },
  { left: "54%", top: "66%", size: 2, dur: "11.6s", delay: "1.9s", drift: "13px" },
  { left: "79%", top: "63%", size: 2, dur: "12.4s", delay: "2.9s", drift: "-7px" },
] as const;

const RAIN_DROPS = [
  { left: "4%", height: 52, dur: "2.5s", delay: "0.1s", opacity: 0.24 },
  { left: "9%", height: 42, dur: "3.0s", delay: "1.2s", opacity: 0.18 },
  { left: "14%", height: 60, dur: "2.3s", delay: "0.7s", opacity: 0.26 },
  { left: "19%", height: 46, dur: "2.8s", delay: "2.1s", opacity: 0.19 },
  { left: "24%", height: 58, dur: "2.4s", delay: "0.4s", opacity: 0.23 },
  { left: "29%", height: 40, dur: "3.2s", delay: "1.6s", opacity: 0.16 },
  { left: "34%", height: 54, dur: "2.6s", delay: "0.9s", opacity: 0.24 },
  { left: "39%", height: 44, dur: "2.9s", delay: "2.4s", opacity: 0.18 },
  { left: "44%", height: 64, dur: "2.2s", delay: "0.3s", opacity: 0.26 },
  { left: "49%", height: 48, dur: "3.1s", delay: "1.8s", opacity: 0.19 },
  { left: "54%", height: 56, dur: "2.5s", delay: "1.0s", opacity: 0.22 },
  { left: "59%", height: 42, dur: "2.8s", delay: "0.2s", opacity: 0.17 },
  { left: "64%", height: 62, dur: "2.4s", delay: "1.5s", opacity: 0.25 },
  { left: "69%", height: 45, dur: "3.0s", delay: "0.6s", opacity: 0.18 },
  { left: "74%", height: 55, dur: "2.6s", delay: "2.0s", opacity: 0.23 },
  { left: "79%", height: 41, dur: "2.9s", delay: "1.1s", opacity: 0.16 },
  { left: "84%", height: 60, dur: "2.3s", delay: "0.5s", opacity: 0.24 },
  { left: "89%", height: 47, dur: "3.1s", delay: "1.7s", opacity: 0.19 },
  { left: "94%", height: 52, dur: "2.7s", delay: "0.8s", opacity: 0.21 },
  { left: "16%", height: 38, dur: "3.3s", delay: "2.6s", opacity: 0.15 },
  { left: "41%", height: 40, dur: "3.1s", delay: "1.4s", opacity: 0.16 },
  { left: "66%", height: 42, dur: "3.2s", delay: "2.3s", opacity: 0.16 },
  { left: "82%", height: 38, dur: "3.4s", delay: "1.9s", opacity: 0.15 },
  { left: "97%", height: 48, dur: "2.8s", delay: "0.4s", opacity: 0.18 },
] as const;

export default function AmbientBackground({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const activeBg = useAmbientBackground();

  if (activeBg === "off") return null;

  return (
    <div
      aria-hidden="true"
      className={`st-ambient-bg pointer-events-none select-none overflow-hidden ${
        embedded ? "absolute inset-0 z-0" : "fixed inset-0 -z-10"
      }`}
    >
      {activeBg === "aurora" && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(165deg, #06090e 0%, #070d12 45%, #09090b 100%)",
            }}
          />
          <div
            className="st-ambient-drift-a absolute -left-[18%] -top-[22%] h-[68vh] w-[78vw] max-w-[920px] rounded-full"
            style={{
              background:
                "radial-gradient(circle at center, rgba(16, 185, 129, 0.20) 0%, rgba(20, 184, 166, 0.08) 42%, transparent 72%)",
            }}
          />
          <div
            className="st-ambient-drift-b absolute -right-[16%] top-[8%] h-[64vh] w-[72vw] max-w-[860px] rounded-full"
            style={{
              background:
                "radial-gradient(circle at center, rgba(99, 102, 241, 0.17) 0%, rgba(56, 189, 248, 0.07) 44%, transparent 72%)",
            }}
          />
          <div
            className="st-ambient-drift-c absolute -bottom-[24%] left-[18%] h-[62vh] w-[76vw] max-w-[900px] rounded-full"
            style={{
              background:
                "radial-gradient(circle at center, rgba(20, 184, 166, 0.14) 0%, rgba(16, 185, 129, 0.05) 45%, transparent 74%)",
            }}
          />
        </>
      )}

      {activeBg === "nebula" && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(165deg, #080612 0%, #0b0816 50%, #09090b 100%)",
            }}
          />
          <div
            className="st-ambient-drift-a absolute -left-[14%] -top-[20%] h-[70vh] w-[80vw] max-w-[940px] rounded-full"
            style={{
              background:
                "radial-gradient(circle at center, rgba(168, 85, 247, 0.20) 0%, rgba(139, 92, 246, 0.08) 44%, transparent 72%)",
            }}
          />
          <div
            className="st-ambient-drift-b absolute -right-[16%] top-[16%] h-[64vh] w-[72vw] max-w-[860px] rounded-full"
            style={{
              background:
                "radial-gradient(circle at center, rgba(59, 130, 246, 0.16) 0%, rgba(99, 102, 241, 0.07) 45%, transparent 73%)",
            }}
          />
          <div
            className="st-ambient-drift-c absolute -bottom-[22%] left-[22%] h-[58vh] w-[72vw] max-w-[820px] rounded-full"
            style={{
              background:
                "radial-gradient(circle at center, rgba(236, 72, 153, 0.11) 0%, rgba(168, 85, 247, 0.05) 44%, transparent 72%)",
            }}
          />
          {NEBULA_STARS.map((star, idx) => (
            <span
              key={idx}
              className="st-ambient-star absolute rounded-full bg-white"
              style={
                {
                  left: star.left,
                  top: star.top,
                  width: `${star.size}px`,
                  height: `${star.size}px`,
                  boxShadow: "0 0 8px rgba(216, 180, 254, 0.7)",
                  "--st-dur": star.dur,
                  "--st-delay": star.delay,
                } as React.CSSProperties
              }
            />
          ))}
        </>
      )}

      {activeBg === "ocean" && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(175deg, #040b14 0%, #061320 48%, #070a10 100%)",
            }}
          />
          <div
            className="st-ambient-wave absolute -left-[25%] -top-[28%] h-[74vh] w-[150vw] rounded-[46%]"
            style={{
              background:
                "radial-gradient(ellipse at center, rgba(56, 189, 248, 0.17) 0%, rgba(14, 165, 233, 0.06) 46%, transparent 74%)",
              animationDuration: "24s",
            }}
          />
          <div
            className="st-ambient-wave absolute -right-[25%] top-[18%] h-[70vh] w-[145vw] rounded-[44%]"
            style={{
              background:
                "radial-gradient(ellipse at center, rgba(20, 184, 166, 0.15) 0%, rgba(6, 182, 212, 0.05) 45%, transparent 74%)",
              animationDuration: "30s",
              animationDirection: "reverse",
            }}
          />
          <div
            className="st-ambient-drift-c absolute -bottom-[26%] left-[12%] h-[60vh] w-[82vw] max-w-[940px] rounded-full"
            style={{
              background:
                "radial-gradient(circle at center, rgba(37, 99, 235, 0.16) 0%, rgba(56, 189, 248, 0.06) 46%, transparent 74%)",
            }}
          />
          {OCEAN_BUBBLES.map((bubble, idx) => (
            <span
              key={idx}
              className="st-ambient-firefly absolute rounded-full bg-cyan-200/80"
              style={
                {
                  left: bubble.left,
                  top: bubble.top,
                  width: `${bubble.size}px`,
                  height: `${bubble.size}px`,
                  boxShadow: "0 0 10px rgba(56, 189, 248, 0.55)",
                  "--st-dur": bubble.dur,
                  "--st-delay": bubble.delay,
                  "--st-drift": bubble.drift,
                } as React.CSSProperties
              }
            />
          ))}
        </>
      )}

      {activeBg === "ember" && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(170deg, #0d0805 0%, #100a07 46%, #09090b 100%)",
            }}
          />
          <div
            className="st-ambient-drift-a absolute -left-[14%] -top-[18%] h-[66vh] w-[76vw] max-w-[880px] rounded-full"
            style={{
              background:
                "radial-gradient(circle at center, rgba(245, 158, 11, 0.19) 0%, rgba(217, 119, 6, 0.07) 44%, transparent 72%)",
            }}
          />
          <div
            className="st-ambient-drift-b absolute -right-[14%] top-[22%] h-[62vh] w-[70vw] max-w-[840px] rounded-full"
            style={{
              background:
                "radial-gradient(circle at center, rgba(249, 115, 22, 0.15) 0%, rgba(234, 88, 12, 0.06) 44%, transparent 72%)",
            }}
          />
          <div
            className="st-ambient-drift-c absolute -bottom-[24%] left-[20%] h-[58vh] w-[76vw] max-w-[900px] rounded-full"
            style={{
              background:
                "radial-gradient(circle at center, rgba(244, 63, 94, 0.10) 0%, rgba(245, 158, 11, 0.04) 45%, transparent 74%)",
            }}
          />
          {EMBER_MOTES.map((mote, idx) => (
            <span
              key={idx}
              className="st-ambient-firefly absolute rounded-full bg-amber-200/85"
              style={
                {
                  left: mote.left,
                  top: mote.top,
                  width: `${mote.size}px`,
                  height: `${mote.size}px`,
                  boxShadow: "0 0 10px rgba(251, 191, 36, 0.6)",
                  "--st-dur": mote.dur,
                  "--st-delay": mote.delay,
                  "--st-drift": mote.drift,
                } as React.CSSProperties
              }
            />
          ))}
        </>
      )}

      {activeBg === "rain" && (
        <>
          <div
            className="absolute inset-0"
            style={{
              background:
                "linear-gradient(175deg, #070b12 0%, #0b111d 52%, #09090b 100%)",
            }}
          />
          <div
            className="st-ambient-drift-a absolute -left-[12%] -top-[24%] h-[62vh] w-[82vw] max-w-[940px] rounded-full"
            style={{
              background:
                "radial-gradient(circle at center, rgba(100, 116, 139, 0.19) 0%, rgba(71, 85, 105, 0.07) 44%, transparent 72%)",
            }}
          />
          <div
            className="st-ambient-drift-b absolute -right-[14%] top-[12%] h-[60vh] w-[72vw] max-w-[840px] rounded-full"
            style={{
              background:
                "radial-gradient(circle at center, rgba(56, 189, 248, 0.11) 0%, rgba(59, 130, 246, 0.05) 44%, transparent 72%)",
            }}
          />
          {RAIN_DROPS.map((drop, idx) => (
            <span
              key={idx}
              className="st-ambient-rain absolute -top-20 w-px rounded-full"
              style={
                {
                  left: drop.left,
                  height: `${drop.height}px`,
                  background:
                    "linear-gradient(to bottom, transparent, rgba(148, 163, 184, 0.72), transparent)",
                  "--st-dur": drop.dur,
                  "--st-delay": drop.delay,
                  "--st-op": drop.opacity,
                } as React.CSSProperties
              }
            />
          ))}
        </>
      )}

      {/* Subtle vignette so center cards & typography stay razor sharp */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 50% 42%, transparent 38%, rgba(4, 4, 8, 0.56) 100%)",
        }}
      />
    </div>
  );
}
