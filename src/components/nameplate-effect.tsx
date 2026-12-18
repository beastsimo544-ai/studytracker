"use client";

import { memo, useId, type CSSProperties } from "react";
import { useEffectsDisabled } from "@/components/use-effects-disabled";
import {
  getNameplateEffectById,
  type NameplateEffectId,
} from "@/lib/nameplate-effects";

type NameplateEffectProps = {
  effectId: NameplateEffectId | null | undefined;
  variant?: "tile" | "card";
  ignoreGlobalDisable?: boolean;
};

const MIST_MOTES = [
  { right: "8%", bottom: "16%", size: 3.5, dur: "4.2s", delay: "0s", drift: "-10px" },
  { right: "18%", bottom: "10%", size: 3, dur: "3.8s", delay: "0.9s", drift: "-6px" },
  { right: "28%", bottom: "18%", size: 4, dur: "4.6s", delay: "1.6s", drift: "-12px" },
  { right: "13%", bottom: "24%", size: 2.5, dur: "3.5s", delay: "2.1s", drift: "-8px" },
];

const TIDE_MOTES = [
  { right: "6%", bottom: "14%", size: 3.5, dur: "3.4s", delay: "0.2s", drift: "-6px" },
  { right: "16%", bottom: "8%", size: 4, dur: "4.1s", delay: "1.0s", drift: "5px" },
  { right: "25%", bottom: "16%", size: 3, dur: "3.2s", delay: "1.7s", drift: "-8px" },
  { right: "33%", bottom: "12%", size: 2.5, dur: "3.9s", delay: "0.6s", drift: "-4px" },
];

const WIND_STREAKS = [
  { top: "24%", right: "2%", width: 42, height: 1.5, dur: "2.2s", delay: "0s" },
  { top: "48%", right: "4%", width: 58, height: 1.5, dur: "2.6s", delay: "0.7s" },
  { top: "68%", right: "0%", width: 48, height: 2, dur: "1.95s", delay: "1.3s" },
  { top: "36%", right: "8%", width: 34, height: 1, dur: "2.4s", delay: "1.8s" },
];

const STORM_SPARKS = [
  { right: "11%", bottom: "18%", size: 3, dur: "2.2s", delay: "0.1s", drift: "-8px" },
  { right: "22%", bottom: "12%", size: 3.5, dur: "2.6s", delay: "0.8s", drift: "7px" },
  { right: "16%", bottom: "28%", size: 2.5, dur: "2.0s", delay: "1.4s", drift: "-6px" },
  { right: "29%", bottom: "16%", size: 3, dur: "2.4s", delay: "0.5s", drift: "9px" },
];

const AMETHYST_STARS = [
  { right: "10%", top: "22%", size: 4, dur: "2.4s", delay: "0.2s" },
  { right: "22%", top: "36%", size: 3, dur: "3.1s", delay: "0.9s" },
  { right: "15%", top: "60%", size: 3.5, dur: "2.7s", delay: "1.4s" },
  { right: "30%", top: "48%", size: 2.5, dur: "3.3s", delay: "0.6s" },
  { right: "6%", top: "46%", size: 3, dur: "2.9s", delay: "1.9s" },
];

const ECLIPSE_STARS = [
  { right: "26%", top: "20%", size: 3, dur: "2.8s", delay: "0.3s" },
  { right: "36%", top: "44%", size: 2.5, dur: "3.5s", delay: "1.1s" },
  { right: "8%", top: "26%", size: 2.5, dur: "3.1s", delay: "1.7s" },
  { right: "20%", bottom: "20%", size: 3, dur: "2.6s", delay: "0.7s" },
];

const SQUALL_GUSTS = [
  { top: "20%", right: "0%", width: 46, height: 1.5, dur: "1.75s", delay: "0s" },
  { top: "44%", right: "4%", width: 54, height: 1.5, dur: "2.05s", delay: "0.6s" },
  { top: "64%", right: "2%", width: 40, height: 1.5, dur: "1.65s", delay: "1.1s" },
];

const NEBULA_STARS = [
  { right: "8%", top: "18%", size: 3.5, dur: "2.5s", delay: "0s" },
  { right: "19%", top: "30%", size: 2.5, dur: "3.2s", delay: "0.8s" },
  { right: "29%", top: "22%", size: 3, dur: "2.9s", delay: "1.5s" },
  { right: "14%", bottom: "24%", size: 3.5, dur: "2.7s", delay: "0.4s" },
  { right: "25%", bottom: "16%", size: 2.5, dur: "3.4s", delay: "1.2s" },
  { right: "35%", top: "58%", size: 2.5, dur: "3.0s", delay: "1.9s" },
];

const GLACIAL_FLAKES = [
  { right: "9%", bottom: "16%", size: 3.5, dur: "3.6s", delay: "0.2s", drift: "-10px" },
  { right: "20%", bottom: "10%", size: 3, dur: "4.1s", delay: "1.0s", drift: "-7px" },
  { right: "29%", bottom: "18%", size: 2.5, dur: "3.3s", delay: "1.6s", drift: "-12px" },
  { right: "15%", bottom: "26%", size: 3, dur: "3.9s", delay: "0.6s", drift: "-5px" },
];

const GOLD_DUST = [
  { right: "6%", bottom: "12%", size: 4, dur: "3.2s", delay: "0s", drift: "-8px" },
  { right: "14%", bottom: "8%", size: 3, dur: "2.7s", delay: "0.6s", drift: "6px" },
  { right: "22%", bottom: "14%", size: 4.5, dur: "3.6s", delay: "1.1s", drift: "-5px" },
  { right: "30%", bottom: "9%", size: 3, dur: "3.0s", delay: "1.7s", drift: "7px" },
  { right: "10%", bottom: "22%", size: 2.5, dur: "2.5s", delay: "0.9s", drift: "-4px" },
  { right: "26%", bottom: "20%", size: 3.5, dur: "3.4s", delay: "1.4s", drift: "5px" },
];

const GOLD_STARS = [
  { right: "12%", top: "18%", size: 4, dur: "2.4s", delay: "0.1s" },
  { right: "24%", top: "30%", size: 3, dur: "2.9s", delay: "0.9s" },
  { right: "7%", top: "48%", size: 3.5, dur: "2.6s", delay: "1.5s" },
  { right: "34%", top: "24%", size: 2.5, dur: "3.2s", delay: "0.5s" },
];

export function getNameplateBorderClass(
  effectId: NameplateEffectId | null | undefined
): string {
  return getNameplateEffectById(effectId)?.borderClass ?? "";
}

export function getNameplateAvatarRingClass(
  effectId: NameplateEffectId | null | undefined
): string {
  return getNameplateEffectById(effectId)?.avatarRingClass ?? "";
}

/**
 * Discord/YouTube-Music-style animated nameplate effects unlocked by
 * the 10 hard study achievements. Anchored to the right/bottom edge so
 * text on the left stays crisp, using GPU-composited transform + opacity only.
 */
const NameplateEffect = memo(function NameplateEffect({
  effectId,
  variant = "tile",
  ignoreGlobalDisable = false,
}: NameplateEffectProps) {
  const effectsDisabled = useEffectsDisabled();
  const uid = useId().replace(/:/g, "");

  if (!effectId || (effectsDisabled && !ignoreGlobalDisable)) return null;

  const isTile = variant === "tile";
  const g1 = `stNpA-${uid}`;
  const g2 = `stNpB-${uid}`;
  const g3 = `stNpC-${uid}`;

  // 1. Obsidian Mist (Grey · Mist)
  if (effectId === "slate_mist") {
    return (
      <div
        aria-hidden="true"
        className="st-nameplate-effect pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      >
        <div
          className="absolute inset-0"
          style={{
            background: isTile
              ? "linear-gradient(108deg, transparent 28%, rgba(148, 163, 184, 0.08) 65%, rgba(203, 213, 225, 0.22) 100%)"
              : "linear-gradient(112deg, transparent 36%, rgba(148, 163, 184, 0.07) 68%, rgba(203, 213, 225, 0.2) 100%)",
          }}
        />
        <div
          className="absolute -bottom-8 -right-6 h-24 w-44 rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(148, 163, 184, 0.28) 0%, rgba(71, 85, 105, 0.14) 55%, transparent 78%)",
            animation: "st-music-glow-pulse 4.2s ease-in-out infinite",
          }}
        />
        <svg
          viewBox="0 0 220 48"
          fill="none"
          preserveAspectRatio="none"
          className={`absolute bottom-0 right-0 ${
            isTile ? "h-10 w-44 opacity-85" : "h-14 w-60 opacity-90"
          }`}
          style={{ animation: "st-np-mist-drift 6.2s ease-in-out infinite" }}
        >
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#64748b" stopOpacity="0" />
              <stop offset="50%" stopColor="#94a3b8" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#cbd5e1" stopOpacity="0.48" />
            </linearGradient>
            <linearGradient id={g2} x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stopColor="#334155" stopOpacity="0" />
              <stop offset="55%" stopColor="#64748b" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#e2e8f0" stopOpacity="0.38" />
            </linearGradient>
          </defs>
          <path
            d="M0 38C36 30 62 18 96 22C128 26 154 10 186 14C202 16 212 12 220 8V48H0V38Z"
            fill={`url(#${g1})`}
          />
          <path
            d="M24 48C58 40 88 28 122 31C154 34 182 22 220 18V48H24Z"
            fill={`url(#${g2})`}
          />
        </svg>
        {MIST_MOTES.map((m, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-slate-200 shadow-[0_0_6px_rgba(203,213,225,0.85)]"
            style={
              {
                right: m.right,
                bottom: m.bottom,
                width: `${m.size}px`,
                height: `${m.size}px`,
                "--drift-x": m.drift,
                animation: `st-music-ember ${m.dur} ease-out ${m.delay} infinite`,
              } as CSSProperties
            }
          />
        ))}
      </div>
    );
  }

  // 2. Abyssal Tide (Dark Blue · Ocean)
  if (effectId === "abyssal_tide") {
    return (
      <div
        aria-hidden="true"
        className="st-nameplate-effect pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      >
        <div
          className="absolute inset-0"
          style={{
            background: isTile
              ? "linear-gradient(108deg, transparent 28%, rgba(29, 78, 216, 0.1) 64%, rgba(37, 99, 235, 0.28) 100%)"
              : "linear-gradient(112deg, transparent 36%, rgba(29, 78, 216, 0.09) 68%, rgba(37, 99, 235, 0.24) 100%)",
          }}
        />
        <div
          className="absolute -bottom-8 -right-4 h-24 w-48 rounded-full"
          style={{
            background:
              "radial-gradient(ellipse at 70% 75%, rgba(37, 99, 235, 0.42) 0%, rgba(30, 58, 138, 0.22) 55%, transparent 78%)",
            animation: "st-music-glow-pulse 3.6s ease-in-out infinite",
          }}
        />
        <svg
          viewBox="0 0 220 52"
          fill="none"
          preserveAspectRatio="none"
          className={`absolute bottom-0 right-0 ${
            isTile ? "h-10 w-44 opacity-90" : "h-14 w-64 opacity-95"
          }`}
          style={{ animation: "st-np-mist-drift 4.6s ease-in-out infinite" }}
        >
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#1e3a8a" stopOpacity="0" />
              <stop offset="45%" stopColor="#1d4ed8" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#60a5fa" stopOpacity="0.62" />
            </linearGradient>
            <linearGradient id={g2} x1="0" y1="1" x2="0.4" y2="0">
              <stop offset="0%" stopColor="#172554" stopOpacity="0.78" />
              <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.42" />
            </linearGradient>
          </defs>
          <path
            d="M0 44C34 36 58 20 88 26C116 32 138 14 166 10C188 7 206 16 220 12V52H0V44Z"
            fill={`url(#${g1})`}
          />
          <path
            d="M28 52C58 42 84 30 112 34C142 38 164 20 192 22C206 23 214 26 220 24V52H28Z"
            fill={`url(#${g2})`}
          />
          <path
            d="M36 46C66 36 90 24 118 28C146 32 168 14 196 16C208 17 215 19 220 18"
            stroke="#93c5fd"
            strokeOpacity="0.55"
            strokeWidth="1.2"
          />
        </svg>
        {TIDE_MOTES.map((m, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-blue-300 shadow-[0_0_7px_rgba(59,130,246,0.95)]"
            style={
              {
                right: m.right,
                bottom: m.bottom,
                width: `${m.size}px`,
                height: `${m.size}px`,
                "--drift-x": m.drift,
                animation: `st-music-ember ${m.dur} ease-out ${m.delay} infinite`,
              } as CSSProperties
            }
          />
        ))}
      </div>
    );
  }

  // 3. Zephyr Gale (Wind · Silver-Teal)
  if (effectId === "zephyr_gale") {
    return (
      <div
        aria-hidden="true"
        className="st-nameplate-effect pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      >
        <div
          className="absolute inset-0"
          style={{
            background: isTile
              ? "linear-gradient(106deg, transparent 30%, rgba(103, 232, 249, 0.08) 66%, rgba(165, 243, 252, 0.22) 100%)"
              : "linear-gradient(112deg, transparent 36%, rgba(103, 232, 249, 0.07) 68%, rgba(165, 243, 252, 0.2) 100%)",
          }}
        />
        <div
          className="absolute -bottom-6 -right-4 h-24 w-44 rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(103, 232, 249, 0.28) 0%, rgba(148, 163, 184, 0.12) 55%, transparent 78%)",
            animation: "st-music-glow-pulse 3.4s ease-in-out infinite",
          }}
        />
        <svg
          viewBox="0 0 220 58"
          fill="none"
          preserveAspectRatio="none"
          className={`absolute bottom-0 right-0 ${
            isTile ? "h-full w-44 opacity-90" : "h-full w-60 opacity-90"
          }`}
          style={{ animation: "st-np-mist-drift 3.4s ease-in-out infinite" }}
        >
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#67e8f9" stopOpacity="0" />
              <stop offset="65%" stopColor="#cffafe" stopOpacity="0.48" />
              <stop offset="100%" stopColor="#67e8f9" stopOpacity="0.65" />
            </linearGradient>
          </defs>
          <path
            d="M12 46C56 46 86 24 128 24C160 24 176 14 218 14"
            stroke={`url(#${g1})`}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M36 52C76 48 104 34 146 34C178 34 190 26 220 26"
            stroke={`url(#${g1})`}
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.72"
          />
          <path
            d="M64 16C98 16 122 8 158 10C184 11 198 6 220 6"
            stroke={`url(#${g1})`}
            strokeWidth="1.1"
            strokeLinecap="round"
            opacity="0.58"
          />
        </svg>
        {WIND_STREAKS.map((streak, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-gradient-to-l from-cyan-100/80 via-cyan-200/45 to-transparent"
            style={{
              top: streak.top,
              right: streak.right,
              width: `${streak.width}px`,
              height: `${streak.height}px`,
              animation: `st-np-wind-streak ${streak.dur} cubic-bezier(0.25, 0.7, 0.45, 1) ${streak.delay} infinite`,
            }}
          />
        ))}
      </div>
    );
  }

  // 4. Volt Tempest (Lightning · Storm Blue)
  if (effectId === "storm_lightning") {
    return (
      <div
        aria-hidden="true"
        className="st-nameplate-effect pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      >
        <div
          className="absolute inset-0"
          style={{
            background: isTile
              ? "linear-gradient(108deg, transparent 28%, rgba(2, 132, 199, 0.1) 64%, rgba(56, 189, 248, 0.28) 100%)"
              : "linear-gradient(112deg, transparent 36%, rgba(2, 132, 199, 0.09) 68%, rgba(56, 189, 248, 0.24) 100%)",
          }}
        />
        <div
          className="absolute -bottom-6 right-0 h-24 w-44 rounded-full"
          style={{
            background:
              "radial-gradient(ellipse at 72% 72%, rgba(56, 189, 248, 0.38) 0%, rgba(12, 74, 110, 0.24) 55%, transparent 78%)",
            animation: "st-music-glow-pulse 2.6s ease-in-out infinite",
          }}
        />
        <svg
          viewBox="0 0 180 62"
          fill="none"
          preserveAspectRatio="none"
          className={`absolute inset-y-0 right-0 h-full ${
            isTile ? "w-36" : "w-52"
          }`}
        >
          <defs>
            <linearGradient id={g1} x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stopColor="#082f49" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#0369a1" stopOpacity="0.25" />
            </linearGradient>
          </defs>
          <path
            d="M42 62C66 56 82 44 106 46C128 48 144 34 180 32V62H42Z"
            fill={`url(#${g1})`}
          />
          <g style={{ animation: "st-np-lightning-flash 3.2s linear infinite" }}>
            <path
              d="M142 0L128 22L141 24L120 48L131 49L114 62"
              stroke="#38bdf8"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.48"
            />
            <path
              d="M142 0L128 22L141 24L120 48L131 49L114 62"
              stroke="#e0f2fe"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M128 22L116 32L122 36"
              stroke="#bae6fd"
              strokeWidth="1.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
          <g
            style={{
              animation: "st-np-lightning-flash-alt 4.1s linear 0.6s infinite",
            }}
          >
            <path
              d="M168 4L158 20L166 22L152 40"
              stroke="#0ea5e9"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.44"
            />
            <path
              d="M168 4L158 20L166 22L152 40"
              stroke="#f0f9ff"
              strokeWidth="1.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </svg>
        {STORM_SPARKS.map((s, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-sky-200 shadow-[0_0_8px_rgba(56,189,248,0.95)]"
            style={
              {
                right: s.right,
                bottom: s.bottom,
                width: `${s.size}px`,
                height: `${s.size}px`,
                "--drift-x": s.drift,
                animation: `st-music-ember ${s.dur} ease-out ${s.delay} infinite`,
              } as CSSProperties
            }
          />
        ))}
      </div>
    );
  }

  // 5. Amethyst Veil (Purple · Crystal)
  if (effectId === "amethyst_veil") {
    return (
      <div
        aria-hidden="true"
        className="st-nameplate-effect pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      >
        <div
          className="absolute inset-0"
          style={{
            background: isTile
              ? "linear-gradient(108deg, transparent 28%, rgba(147, 51, 234, 0.1) 64%, rgba(168, 85, 247, 0.28) 100%)"
              : "linear-gradient(112deg, transparent 36%, rgba(147, 51, 234, 0.09) 68%, rgba(168, 85, 247, 0.24) 100%)",
          }}
        />
        <div
          className="absolute -bottom-7 right-0 h-24 w-44 rounded-full"
          style={{
            background:
              "radial-gradient(ellipse at 72% 76%, rgba(168, 85, 247, 0.4) 0%, rgba(107, 33, 168, 0.18) 55%, transparent 78%)",
            animation: "st-music-glow-pulse 3.2s ease-in-out infinite",
          }}
        />
        <svg
          viewBox="0 0 180 60"
          fill="none"
          preserveAspectRatio="none"
          className={`absolute bottom-0 right-0 ${
            isTile ? "h-12 w-36 opacity-90" : "h-16 w-48 opacity-95"
          }`}
        >
          <defs>
            <linearGradient id={g1} x1="0" y1="1" x2="0.5" y2="0">
              <stop offset="0%" stopColor="#6b21a8" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#d8b4fe" stopOpacity="0.22" />
            </linearGradient>
            <linearGradient id={g2} x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#9333ea" stopOpacity="0.78" />
              <stop offset="100%" stopColor="#f3e8ff" stopOpacity="0.34" />
            </linearGradient>
          </defs>
          <polygon points="104,60 116,28 130,60" fill={`url(#${g1})`} />
          <polygon points="124,60 142,10 158,60" fill={`url(#${g2})`} />
          <polygon points="148,60 166,22 180,60" fill={`url(#${g1})`} />
          <polygon points="84,60 98,40 112,60" fill={`url(#${g1})`} opacity="0.75" />
          <polyline
            points="124,60 142,10 158,60"
            stroke="#e9d5ff"
            strokeOpacity="0.5"
            strokeWidth="0.9"
          />
        </svg>
        {AMETHYST_STARS.map((st, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-purple-200 shadow-[0_0_8px_rgba(192,132,252,0.95)]"
            style={{
              right: st.right,
              top: st.top,
              width: `${st.size}px`,
              height: `${st.size}px`,
              animation: `st-np-twinkle ${st.dur} ease-in-out ${st.delay} infinite`,
            }}
          />
        ))}
      </div>
    );
  }

  // 6. Midnight Eclipse (Dark Blue · Lunar)
  if (effectId === "cobalt_eclipse") {
    return (
      <div
        aria-hidden="true"
        className="st-nameplate-effect pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      >
        <div
          className="absolute inset-0"
          style={{
            background: isTile
              ? "linear-gradient(108deg, transparent 28%, rgba(49, 46, 129, 0.14) 64%, rgba(79, 70, 229, 0.3) 100%)"
              : "linear-gradient(112deg, transparent 36%, rgba(49, 46, 129, 0.12) 68%, rgba(79, 70, 229, 0.25) 100%)",
          }}
        />
        <span
          className="absolute -right-5 top-1/2 h-20 w-20 -translate-y-1/2 rounded-full border border-indigo-400/40"
          style={{
            animation: "st-music-ripple 3.8s cubic-bezier(0.2, 0.7, 0.4, 1) infinite",
          }}
        />
        <svg
          viewBox="0 0 120 72"
          fill="none"
          className={`absolute right-0 top-1/2 -translate-y-1/2 ${
            isTile ? "h-16 w-28" : "h-24 w-40"
          }`}
        >
          <defs>
            <radialGradient id={g1} cx="68%" cy="50%" r="48%">
              <stop offset="0%" stopColor="#818cf8" stopOpacity="0.6" />
              <stop offset="52%" stopColor="#3730a3" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#1e1b4b" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="82" cy="36" r="32" fill={`url(#${g1})`} />
          <circle
            cx="84"
            cy="36"
            r="16"
            fill="#09090b"
            stroke="#818cf8"
            strokeWidth="1.6"
            strokeOpacity="0.88"
          />
          <circle cx="79" cy="34" r="14.5" fill="#09090b" />
          <path
            d="M95 24A16 16 0 0 1 78 51"
            stroke="#c7d2fe"
            strokeWidth="1.3"
            strokeLinecap="round"
            opacity="0.85"
          />
        </svg>
        {ECLIPSE_STARS.map((st, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-indigo-200 shadow-[0_0_7px_rgba(129,140,248,0.95)]"
            style={{
              right: st.right,
              ...(st.top ? { top: st.top } : { bottom: st.bottom }),
              width: `${st.size}px`,
              height: `${st.size}px`,
              animation: `st-np-twinkle ${st.dur} ease-in-out ${st.delay} infinite`,
            }}
          />
        ))}
      </div>
    );
  }

  // 7. Phantom Storm (Grey · Violet Lightning)
  if (effectId === "phantom_squall") {
    return (
      <div
        aria-hidden="true"
        className="st-nameplate-effect pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      >
        <div
          className="absolute inset-0"
          style={{
            background: isTile
              ? "linear-gradient(108deg, transparent 28%, rgba(113, 113, 122, 0.12) 60%, rgba(139, 92, 246, 0.24) 100%)"
              : "linear-gradient(112deg, transparent 36%, rgba(113, 113, 122, 0.1) 64%, rgba(139, 92, 246, 0.22) 100%)",
          }}
        />
        <svg
          viewBox="0 0 180 62"
          fill="none"
          preserveAspectRatio="none"
          className={`absolute inset-y-0 right-0 h-full ${
            isTile ? "w-40" : "w-56"
          }`}
        >
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#3f3f46" stopOpacity="0.15" />
              <stop offset="100%" stopColor="#27272a" stopOpacity="0.72" />
            </linearGradient>
          </defs>
          <path
            d="M36 62C64 46 84 36 112 40C138 44 152 24 180 26V62H36Z"
            fill={`url(#${g1})`}
          />
          <g
            style={{
              animation: "st-np-lightning-flash 2.9s linear 0.3s infinite",
            }}
          >
            <path
              d="M148 0L134 24L147 26L126 52L135 54L122 62"
              stroke="#a78bfa"
              strokeWidth="4.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.52"
            />
            <path
              d="M148 0L134 24L147 26L126 52L135 54L122 62"
              stroke="#f5f3ff"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
          <g
            style={{
              animation: "st-np-lightning-flash-alt 3.7s linear infinite",
            }}
          >
            <path
              d="M120 6L112 22L118 24L106 42"
              stroke="#d4d4d8"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.85"
            />
          </g>
        </svg>
        {SQUALL_GUSTS.map((g, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-gradient-to-l from-zinc-200/75 via-violet-200/40 to-transparent"
            style={{
              top: g.top,
              right: g.right,
              width: `${g.width}px`,
              height: `${g.height}px`,
              animation: `st-np-wind-streak ${g.dur} linear ${g.delay} infinite`,
            }}
          />
        ))}
      </div>
    );
  }

  // 8. Void Nebula (Deep Purple · Cosmic)
  if (effectId === "void_nebula") {
    return (
      <div
        aria-hidden="true"
        className="st-nameplate-effect pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      >
        <div
          className="absolute inset-0"
          style={{
            background: isTile
              ? "linear-gradient(108deg, transparent 26%, rgba(126, 34, 206, 0.14) 60%, rgba(192, 38, 211, 0.3) 100%)"
              : "linear-gradient(112deg, transparent 34%, rgba(126, 34, 206, 0.12) 64%, rgba(192, 38, 211, 0.26) 100%)",
          }}
        />
        <div
          className="absolute -bottom-8 -right-6 h-28 w-48 rounded-full"
          style={{
            background:
              "radial-gradient(ellipse at 65% 65%, rgba(192, 38, 211, 0.42) 0%, rgba(88, 28, 135, 0.24) 52%, transparent 78%)",
            animation: "st-music-glow-pulse 3.4s ease-in-out infinite",
          }}
        />
        <svg
          viewBox="0 0 220 62"
          fill="none"
          preserveAspectRatio="none"
          className={`absolute inset-y-0 right-0 h-full ${
            isTile ? "w-44 opacity-90" : "w-60 opacity-95"
          }`}
          style={{ animation: "st-np-mist-drift 5.6s ease-in-out infinite" }}
        >
          <defs>
            <linearGradient id={g1} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#6b21a8" stopOpacity="0" />
              <stop offset="50%" stopColor="#a855f7" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#e879f9" stopOpacity="0.54" />
            </linearGradient>
            <linearGradient id={g2} x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stopColor="#4c1d95" stopOpacity="0" />
              <stop offset="60%" stopColor="#c026d3" stopOpacity="0.36" />
              <stop offset="100%" stopColor="#f5d0fe" stopOpacity="0.38" />
            </linearGradient>
          </defs>
          <path
            d="M16 62C56 42 88 44 124 22C154 4 188 18 220 6V62H16Z"
            fill={`url(#${g1})`}
          />
          <path
            d="M64 62C96 46 132 34 164 38C188 41 206 24 220 20V62H64Z"
            fill={`url(#${g2})`}
          />
          <ellipse
            cx="176"
            cy="32"
            rx="42"
            ry="11"
            transform="rotate(-18 176 32)"
            stroke="#f0abfc"
            strokeOpacity="0.42"
            strokeWidth="1"
          />
        </svg>
        {NEBULA_STARS.map((st, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-fuchsia-200 shadow-[0_0_8px_rgba(232,121,249,0.95)]"
            style={{
              right: st.right,
              ...(st.top ? { top: st.top } : { bottom: st.bottom }),
              width: `${st.size}px`,
              height: `${st.size}px`,
              animation: `st-np-twinkle ${st.dur} ease-in-out ${st.delay} infinite`,
            }}
          />
        ))}
      </div>
    );
  }

  // 9. Glacial Steel (Frosted Grey · Ice)
  if (effectId === "glacial_monolith") {
    return (
      <div
        aria-hidden="true"
        className="st-nameplate-effect pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      >
        <div
          className="absolute inset-0"
          style={{
            background: isTile
              ? "linear-gradient(108deg, transparent 26%, rgba(148, 163, 184, 0.12) 60%, rgba(226, 232, 240, 0.28) 100%)"
              : "linear-gradient(112deg, transparent 34%, rgba(148, 163, 184, 0.1) 64%, rgba(226, 232, 240, 0.24) 100%)",
          }}
        />
        <span
          className="absolute -inset-y-6 left-0 w-16 bg-gradient-to-r from-transparent via-slate-100/25 to-transparent"
          style={{ animation: "st-np-sheen-sweep 4.4s ease-in-out infinite" }}
        />
        <svg
          viewBox="0 0 180 62"
          fill="none"
          preserveAspectRatio="none"
          className={`absolute bottom-0 right-0 ${
            isTile ? "h-12 w-40 opacity-90" : "h-16 w-52 opacity-95"
          }`}
        >
          <defs>
            <linearGradient id={g1} x1="0" y1="1" x2="0.4" y2="0">
              <stop offset="0%" stopColor="#334155" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#e2e8f0" stopOpacity="0.34" />
            </linearGradient>
            <linearGradient id={g2} x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#64748b" stopOpacity="0.82" />
              <stop offset="100%" stopColor="#f8fafc" stopOpacity="0.52" />
            </linearGradient>
          </defs>
          <polygon points="88,62 112,26 132,62" fill={`url(#${g1})`} />
          <polygon points="116,62 142,8 164,62" fill={`url(#${g2})`} />
          <polygon points="148,62 170,20 180,62" fill={`url(#${g1})`} />
          <polyline
            points="116,62 142,8 164,62"
            stroke="#f1f5f9"
            strokeOpacity="0.65"
            strokeWidth="1"
          />
          <polyline
            points="88,62 112,26 132,62"
            stroke="#bae6fd"
            strokeOpacity="0.45"
            strokeWidth="0.9"
          />
        </svg>
        {GLACIAL_FLAKES.map((f, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-slate-100 shadow-[0_0_7px_rgba(226,232,240,0.95)]"
            style={
              {
                right: f.right,
                bottom: f.bottom,
                width: `${f.size}px`,
                height: `${f.size}px`,
                "--drift-x": f.drift,
                animation: `st-music-ember ${f.dur} ease-out ${f.delay} infinite`,
              } as CSSProperties
            }
          />
        ))}
      </div>
    );
  }

  // 10. Sovereign Gold (Golden · Mythic — 500h Sovereign)
  return (
    <div
      aria-hidden="true"
      className="st-nameplate-effect pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
    >
      <div
        className="absolute inset-0"
        style={{
          background: isTile
            ? "linear-gradient(106deg, transparent 22%, rgba(217, 119, 6, 0.14) 56%, rgba(250, 204, 21, 0.34) 100%)"
            : "linear-gradient(112deg, transparent 30%, rgba(217, 119, 6, 0.12) 60%, rgba(250, 204, 21, 0.3) 100%)",
        }}
      />
      <div
        className="absolute -right-8 -top-10 h-28 w-44 rounded-full"
        style={{
          background:
            "radial-gradient(circle, rgba(254, 240, 138, 0.44) 0%, rgba(250, 204, 21, 0.18) 46%, transparent 74%)",
          animation: "st-music-glow-pulse 2.8s ease-in-out infinite",
        }}
      />
      <span
        className="absolute -inset-y-8 left-0 w-20 bg-gradient-to-r from-transparent via-yellow-200/38 to-transparent"
        style={{ animation: "st-np-sheen-sweep 3.4s ease-in-out infinite" }}
      />
      <svg
        viewBox="0 0 220 58"
        fill="none"
        preserveAspectRatio="none"
        className={`absolute bottom-0 right-0 ${
          isTile ? "h-12 w-48 opacity-95" : "h-16 w-64 opacity-95"
        }`}
        style={{ animation: "st-np-mist-drift 5.2s ease-in-out infinite" }}
      >
        <defs>
          <linearGradient id={g1} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#b45309" stopOpacity="0" />
            <stop offset="45%" stopColor="#f59e0b" stopOpacity="0.46" />
            <stop offset="100%" stopColor="#fef08a" stopOpacity="0.72" />
          </linearGradient>
          <linearGradient id={g2} x1="0" y1="1" x2="0.4" y2="0">
            <stop offset="0%" stopColor="#92400e" stopOpacity="0.75" />
            <stop offset="65%" stopColor="#eab308" stopOpacity="0.52" />
            <stop offset="100%" stopColor="#fef9c3" stopOpacity="0.28" />
          </linearGradient>
          <linearGradient id={g3} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#fde047" stopOpacity="0" />
            <stop offset="60%" stopColor="#fef08a" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.75" />
          </linearGradient>
        </defs>
        <path
          d="M0 50C38 42 66 26 102 32C134 37 156 14 188 18C204 20 212 12 220 8V58H0V50Z"
          fill={`url(#${g1})`}
        />
        <path
          d="M42 58C76 48 106 36 138 40C166 43 190 22 220 20V58H42Z"
          fill={`url(#${g2})`}
        />
        <path
          d="M52 52C84 42 114 30 144 34C172 37 194 18 220 14"
          stroke={`url(#${g3})`}
          strokeWidth="1.4"
        />
      </svg>
      {GOLD_STARS.map((st, idx) => (
        <span
          key={idx}
          className="absolute rounded-full bg-yellow-100 shadow-[0_0_9px_rgba(250,204,21,0.98)]"
          style={{
            right: st.right,
            top: st.top,
            width: `${st.size}px`,
            height: `${st.size}px`,
            animation: `st-np-twinkle ${st.dur} ease-in-out ${st.delay} infinite`,
          }}
        />
      ))}
      {GOLD_DUST.map((d, idx) => (
        <span
          key={idx}
          className="absolute rounded-full bg-amber-200 shadow-[0_0_8px_rgba(250,204,21,0.95)]"
          style={
            {
              right: d.right,
              bottom: d.bottom,
              width: `${d.size}px`,
              height: `${d.size}px`,
              "--drift-x": d.drift,
              animation: `st-music-ember ${d.dur} ease-out ${d.delay} infinite`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
});

export default NameplateEffect;
