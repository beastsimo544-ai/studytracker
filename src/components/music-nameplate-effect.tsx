"use client";

import { memo, useId, type CSSProperties } from "react";
import { useEffectsDisabled } from "@/components/use-effects-disabled";
import type { NowPlayingSource } from "@/lib/now-playing-math";

type MusicNameplateEffectProps = {
  source: NowPlayingSource | null | undefined;
  variant?: "tile" | "card";
  alwaysShow?: boolean;
};

const SPOTIFY_MOTES = [
  { right: "14%", bottom: "16%", size: 3, dur: "3.1s", delay: "0s", drift: "-6px" },
  { right: "26%", bottom: "10%", size: 4, dur: "3.8s", delay: "1.1s", drift: "7px" },
  { right: "8%", bottom: "22%", size: 3, dur: "2.9s", delay: "0.5s", drift: "-4px" },
];

const YT_EMBERS = [
  { right: "7%", bottom: "10%", size: 3.5, dur: "2.6s", delay: "0s", drift: "-8px" },
  { right: "14%", bottom: "6%", size: 4.5, dur: "3.1s", delay: "0.6s", drift: "6px" },
  { right: "21%", bottom: "12%", size: 3, dur: "2.4s", delay: "1.2s", drift: "-5px" },
  { right: "29%", bottom: "8%", size: 4, dur: "3.4s", delay: "0.3s", drift: "9px" },
  { right: "11%", bottom: "18%", size: 2.5, dur: "2.2s", delay: "1.5s", drift: "-6px" },
  { right: "24%", bottom: "14%", size: 3.5, dur: "2.9s", delay: "0.9s", drift: "5px" },
];

const SOUNDCLOUD_DUST = [
  { right: "9%", bottom: "14%", size: 3.5, dur: "3.2s", delay: "0.2s", drift: "-10px" },
  { right: "19%", bottom: "10%", size: 3, dur: "3.7s", delay: "1.1s", drift: "-12px" },
  { right: "28%", bottom: "16%", size: 4, dur: "2.9s", delay: "0.6s", drift: "-8px" },
  { right: "35%", bottom: "12%", size: 2.5, dur: "3.5s", delay: "1.7s", drift: "-11px" },
];

export function getMusicNameplateBorderClass(
  source: NowPlayingSource | null | undefined
): string {
  switch (source) {
    case "spotify":
      return "border-[#1DB954]/45 hover:border-[#1DB954]/70";
    case "youtube_music":
      return "border-rose-500/45 hover:border-rose-400/70";
    case "soundcloud":
      return "border-orange-500/45 hover:border-orange-400/70";
    default:
      return "";
  }
}

export function getMusicAvatarRingClass(
  source: NowPlayingSource | null | undefined
): string {
  switch (source) {
    case "spotify":
      return "ring-[1.5px] ring-[#1DB954]/75 shadow-[0_0_10px_rgba(29,185,84,0.45)]";
    case "youtube_music":
      return "ring-[1.5px] ring-[#FF0033]/75 shadow-[0_0_10px_rgba(255,0,51,0.45)]";
    case "soundcloud":
      return "ring-[1.5px] ring-[#FF5500]/75 shadow-[0_0_10px_rgba(255,85,0,0.45)]";
    default:
      return "";
  }
}

/**
 * Discord-nameplate-style animated music effects for Pro users.
 * Anchored along the right/bottom edge so card text stays crisp, and uses
 * GPU-composited transform + opacity animations only.
 */
const MusicNameplateEffect = memo(function MusicNameplateEffect({
  source,
  variant = "tile",
  alwaysShow = false,
}: MusicNameplateEffectProps) {
  const effectsDisabled = useEffectsDisabled();
  const uid = useId().replace(/:/g, "");

  if (!source || (!alwaysShow && effectsDisabled)) return null;

  const isTile = variant === "tile";
  const ytOuterId = `stYtFlameOuter-${uid}`;
  const ytCoreId = `stYtFlameCore-${uid}`;
  const scBackId = `stScWaveBack-${uid}`;
  const scFrontId = `stScWaveFront-${uid}`;

  if (source === "spotify") {
    return (
      <div
        aria-hidden="true"
        className="st-music-effect pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      >
        <div
          className="absolute inset-0"
          style={{
            background: isTile
              ? "linear-gradient(105deg, transparent 28%, rgba(29, 185, 84, 0.08) 65%, rgba(29, 185, 84, 0.22) 100%)"
              : "linear-gradient(112deg, transparent 35%, rgba(29, 185, 84, 0.07) 68%, rgba(29, 185, 84, 0.2) 100%)",
          }}
        />
        <div
          className="absolute -bottom-8 -right-8 h-28 w-36 rounded-full"
          style={{
            background:
              "radial-gradient(circle, rgba(29, 185, 84, 0.34) 0%, rgba(16, 185, 129, 0.1) 55%, transparent 75%)",
            animation: "st-music-glow-pulse 3.6s ease-in-out infinite",
          }}
        />

        {/* Expanding emerald acoustic rings */}
        <span
          className="absolute -bottom-5 -right-3 h-16 w-16 rounded-full border border-[#1DB954]/45"
          style={{
            animation: "st-music-ripple 3.2s cubic-bezier(0.2, 0.7, 0.4, 1) infinite",
          }}
        />
        <span
          className="absolute -bottom-5 -right-3 h-16 w-16 rounded-full border border-emerald-300/35"
          style={{
            animation: "st-music-ripple 3.2s cubic-bezier(0.2, 0.7, 0.4, 1) 1.6s infinite",
          }}
        />

        {/* Subtle emerald floating motes */}
        {SPOTIFY_MOTES.map((mote, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-emerald-300 shadow-[0_0_6px_rgba(29,185,84,0.9)]"
            style={
              {
                right: mote.right,
                bottom: mote.bottom,
                width: `${mote.size}px`,
                height: `${mote.size}px`,
                "--drift-x": mote.drift,
                animation: `st-music-ember ${mote.dur} ease-out ${mote.delay} infinite`,
              } as CSSProperties
            }
          />
        ))}
      </div>
    );
  }

  if (source === "youtube_music") {
    return (
      <div
        aria-hidden="true"
        className="st-music-effect pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      >
        <div
          className="absolute inset-0"
          style={{
            background: isTile
              ? "linear-gradient(108deg, transparent 28%, rgba(255, 0, 51, 0.08) 64%, rgba(244, 63, 94, 0.24) 100%)"
              : "linear-gradient(114deg, transparent 36%, rgba(255, 0, 51, 0.08) 68%, rgba(244, 63, 94, 0.22) 100%)",
          }}
        />
        <div
          className="absolute -bottom-7 right-0 h-24 w-44 rounded-full"
          style={{
            background:
              "radial-gradient(ellipse at 70% 75%, rgba(255, 0, 51, 0.36) 0%, rgba(225, 29, 72, 0.14) 55%, transparent 78%)",
            animation: "st-music-glow-pulse 2.8s ease-in-out infinite",
          }}
        />

        {/* Stylized Discord-style crimson plasma/flame silhouette */}
        <svg
          viewBox="0 0 180 56"
          fill="none"
          preserveAspectRatio="none"
          className={`absolute bottom-0 right-0 origin-bottom ${
            isTile ? "h-10 w-36 opacity-85" : "h-14 w-52 opacity-90"
          }`}
          style={{
            animation: "st-music-flame-flicker 2.4s ease-in-out infinite",
          }}
        >
          <defs>
            <linearGradient id={ytOuterId} x1="0" y1="1" x2="0.4" y2="0">
              <stop offset="0%" stopColor="#FF0033" stopOpacity="0.6" />
              <stop offset="65%" stopColor="#FB7185" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#FDA4AF" stopOpacity="0.05" />
            </linearGradient>
            <linearGradient id={ytCoreId} x1="0" y1="1" x2="0" y2="0">
              <stop offset="0%" stopColor="#FF1A47" stopOpacity="0.72" />
              <stop offset="100%" stopColor="#FECDD3" stopOpacity="0.18" />
            </linearGradient>
          </defs>
          <path
            d="M180 56H28C54 53 68 42 78 33C82 41 91 40 96 29C100 37 110 34 117 20C122 30 131 28 139 14C144 25 153 22 162 8C167 17 174 15 180 4V56Z"
            fill={`url(#${ytOuterId})`}
          />
          <path
            d="M180 56H62C84 53 96 45 104 37C109 44 118 42 124 31C129 39 138 36 146 23C152 33 162 29 170 17C174 24 177 23 180 18V56Z"
            fill={`url(#${ytCoreId})`}
          />
        </svg>

        {/* Rising ruby embers */}
        {YT_EMBERS.map((ember, idx) => (
          <span
            key={idx}
            className="absolute rounded-full bg-rose-300 shadow-[0_0_7px_rgba(255,0,51,0.95)]"
            style={
              {
                right: ember.right,
                bottom: ember.bottom,
                width: `${ember.size}px`,
                height: `${ember.size}px`,
                "--drift-x": ember.drift,
                animation: `st-music-ember ${ember.dur} ease-out ${ember.delay} infinite`,
              } as CSSProperties
            }
          />
        ))}
      </div>
    );
  }

  // SoundCloud — Sunset orange dual audio waveform ribbons + micro waveform bars
  return (
    <div
      aria-hidden="true"
      className="st-music-effect pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
    >
      <div
        className="absolute inset-0"
        style={{
          background: isTile
            ? "linear-gradient(106deg, transparent 28%, rgba(255, 85, 0, 0.08) 65%, rgba(249, 115, 22, 0.24) 100%)"
            : "linear-gradient(112deg, transparent 36%, rgba(255, 85, 0, 0.08) 68%, rgba(249, 115, 22, 0.22) 100%)",
        }}
      />
      <div
        className="absolute -bottom-8 -right-4 h-24 w-44 rounded-full"
        style={{
          background:
            "radial-gradient(circle, rgba(255, 85, 0, 0.34) 0%, rgba(251, 146, 60, 0.12) 56%, transparent 78%)",
          animation: "st-music-glow-pulse 3.4s ease-in-out infinite",
        }}
      />

      {/* Gliding SoundCloud sunset wave ribbon */}
      <svg
        viewBox="0 0 220 42"
        fill="none"
        preserveAspectRatio="none"
        className={`absolute -bottom-0.5 right-0 ${
          isTile ? "h-8 w-44 opacity-80" : "h-12 w-60 opacity-85"
        }`}
        style={{
          animation: "st-music-wave-drift 4.6s ease-in-out infinite",
        }}
      >
        <defs>
          <linearGradient id={scBackId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#FF5500" stopOpacity="0" />
            <stop offset="45%" stopColor="#FF5500" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#FDBA74" stopOpacity="0.52" />
          </linearGradient>
          <linearGradient id={scFrontId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#FB923C" stopOpacity="0" />
            <stop offset="55%" stopColor="#FF5500" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#FED7AA" stopOpacity="0.42" />
          </linearGradient>
        </defs>
        <path
          d="M0 36C38 36 56 22 86 24C116 26 132 10 162 12C190 14 202 6 220 8V42H0V36Z"
          fill={`url(#${scBackId})`}
        />
        <path
          d="M18 42C52 38 72 28 102 30C132 32 150 18 178 20C198 21 210 15 220 14V42H18Z"
          fill={`url(#${scFrontId})`}
        />
      </svg>

      {/* Drifting amber stardust */}
      {SOUNDCLOUD_DUST.map((mote, idx) => (
        <span
          key={idx}
          className="absolute rounded-full bg-amber-300 shadow-[0_0_6px_rgba(255,85,0,0.9)]"
          style={
            {
              right: mote.right,
              bottom: mote.bottom,
              width: `${mote.size}px`,
              height: `${mote.size}px`,
              "--drift-x": mote.drift,
              animation: `st-music-ember ${mote.dur} ease-out ${mote.delay} infinite`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
});

export default MusicNameplateEffect;
