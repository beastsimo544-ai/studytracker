"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useResolvedColorMode } from "@/components/color-mode-sync";
import { useEffectsDisabled } from "@/components/use-effects-disabled";
import {
  AMBIENT_BACKGROUND_STORAGE_KEY,
  AMBIENT_BACKGROUND_UPDATED_EVENT,
  type ActiveAmbientBackgroundId,
  type AmbientBackgroundId,
  loadAmbientBackground,
} from "@/lib/ambient-background";
import { CLOUD_PREFS_HYDRATED_EVENT } from "@/lib/cloud-prefs-sync";
import { AMBIENT_LIGHTNING_FLASH_EVENT } from "@/lib/focus-soundscapes";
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

const BACKDROP_GRADIENTS: Record<ActiveAmbientBackgroundId, string> = {
  snow: "radial-gradient(circle at 82% 14%, rgba(148, 197, 255, 0.16) 0%, rgba(56, 189, 248, 0.04) 26%, transparent 54%), linear-gradient(175deg, #060b16 0%, #091224 46%, #070a12 100%)",
  rain: "radial-gradient(ellipse 90% 45% at 50% 0%, rgba(59, 130, 246, 0.13) 0%, transparent 65%), linear-gradient(180deg, #060b13 0%, #0a1423 50%, #070a10 100%)",
  storm:
    "radial-gradient(ellipse 85% 42% at 38% 8%, rgba(99, 102, 241, 0.16) 0%, transparent 62%), radial-gradient(ellipse 70% 36% at 74% 12%, rgba(139, 92, 246, 0.12) 0%, transparent 60%), linear-gradient(180deg, #070712 0%, #0d0f22 45%, #07080f 100%)",
  wind: "radial-gradient(ellipse 85% 50% at 22% 18%, rgba(45, 212, 191, 0.12) 0%, transparent 64%), radial-gradient(ellipse 80% 48% at 78% 72%, rgba(16, 185, 129, 0.09) 0%, transparent 62%), linear-gradient(172deg, #050f12 0%, #07191b 50%, #060b0e 100%)",
  fireflies:
    "radial-gradient(ellipse 95% 48% at 50% 96%, rgba(34, 84, 48, 0.24) 0%, transparent 72%), radial-gradient(ellipse 75% 40% at 72% 16%, rgba(16, 185, 129, 0.08) 0%, transparent 65%), linear-gradient(180deg, #050c09 0%, #08150f 52%, #060908 100%)",
};

const LIGHT_BACKDROP_GRADIENTS: Record<ActiveAmbientBackgroundId, string> = {
  snow: "radial-gradient(circle at 82% 14%, rgba(125, 211, 252, 0.28) 0%, rgba(186, 230, 253, 0.14) 30%, transparent 60%), linear-gradient(175deg, #eef4fb 0%, #f5f8fc 48%, #f1f5f9 100%)",
  rain: "radial-gradient(ellipse 90% 45% at 50% 0%, rgba(96, 165, 250, 0.18) 0%, transparent 65%), linear-gradient(180deg, #eaf1f9 0%, #f2f6fb 52%, #edf2f7 100%)",
  storm:
    "radial-gradient(ellipse 85% 42% at 38% 8%, rgba(129, 140, 248, 0.18) 0%, transparent 62%), radial-gradient(ellipse 70% 36% at 74% 12%, rgba(167, 139, 250, 0.14) 0%, transparent 60%), linear-gradient(180deg, #eceef7 0%, #f3f4fa 48%, #eef0f6 100%)",
  wind: "radial-gradient(ellipse 85% 50% at 22% 18%, rgba(45, 212, 191, 0.14) 0%, transparent 64%), radial-gradient(ellipse 80% 48% at 78% 72%, rgba(16, 185, 129, 0.1) 0%, transparent 62%), linear-gradient(172deg, #edf7f6 0%, #f2faf8 50%, #eef4f4 100%)",
  fireflies:
    "radial-gradient(ellipse 95% 48% at 50% 96%, rgba(134, 239, 172, 0.18) 0%, transparent 72%), radial-gradient(ellipse 75% 40% at 72% 16%, rgba(253, 224, 71, 0.12) 0%, transparent 65%), linear-gradient(180deg, #f1f8f3 0%, #f5faf6 52%, #f0f5f1 100%)",
};

function randBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

interface SnowFlake {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  swayAmp: number;
  swayFreq: number;
  phase: number;
  alpha: number;
  depth: number;
}

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  width: number;
  alpha: number;
  depth: number;
}

interface RainRipple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  speed: number;
}

interface LightningSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  isBranch: boolean;
}

interface StormCloud {
  x: number;
  y: number;
  rx: number;
  ry: number;
  vx: number;
  alpha: number;
}

interface WindStream {
  yBase: number;
  speed: number;
  amp: number;
  freq: number;
  phase: number;
  length: number;
  xHead: number;
  alpha: number;
  lineWidth: number;
}

interface BreezeLeaf {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  spin: number;
  flip: number;
  flipSpeed: number;
  alpha: number;
  hue: string;
}

interface FireflyParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
  pulseSpeed: number;
  driftPhase: number;
  warm: boolean;
}

function createLightningSegments(width: number, height: number): {
  originX: number;
  originY: number;
  segments: LightningSegment[];
} {
  const originX = randBetween(width * 0.16, width * 0.84);
  const originY = randBetween(0, height * 0.06);
  const targetY = randBetween(height * 0.34, height * 0.62);
  const segments: LightningSegment[] = [];

  let cx = originX;
  let cy = originY;
  const steps = 11 + Math.floor(Math.random() * 6);
  const stepY = (targetY - originY) / steps;
  const driftBias = randBetween(-14, 14);

  for (let i = 0; i < steps; i += 1) {
    const nx = cx + driftBias + randBetween(-26, 26);
    const ny = cy + stepY * randBetween(0.8, 1.2);
    segments.push({
      x1: cx,
      y1: cy,
      x2: nx,
      y2: ny,
      width: 2.1 - (i / steps) * 0.8,
      isBranch: false,
    });

    if (i > 1 && i < steps - 2 && Math.random() < 0.42) {
      let bx = nx;
      let by = ny;
      const bSteps = 3 + Math.floor(Math.random() * 3);
      const bDir = Math.random() < 0.5 ? -1 : 1;
      for (let b = 0; b < bSteps; b += 1) {
        const bnx = bx + bDir * randBetween(10, 24) + randBetween(-6, 6);
        const bny = by + stepY * randBetween(0.55, 0.95);
        segments.push({
          x1: bx,
          y1: by,
          x2: bnx,
          y2: bny,
          width: Math.max(0.7, 1.15 - b * 0.2),
          isBranch: true,
        });
        bx = bnx;
        by = bny;
      }
    }

    cx = nx;
    cy = ny;
  }

  return { originX, originY, segments };
}

export default function AmbientBackground({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const chosenBg = useAmbientBackground();
  const effectsDisabled = useEffectsDisabled();
  const colorMode = useResolvedColorMode();
  const isLightMode = colorMode === "light";
  const activeBg = effectsDisabled ? "off" : chosenBg;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (activeBg === "off") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    );

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let lastTime = 0;
    let elapsed = 0;

    let snowFlakes: SnowFlake[] = [];
    let rainDrops: RainDrop[] = [];
    let rainRipples: RainRipple[] = [];
    let stormClouds: StormCloud[] = [];
    let windStreams: WindStream[] = [];
    let breezeLeaves: BreezeLeaf[] = [];
    let fireflies: FireflyParticle[] = [];

    let lightningCooldown = randBetween(2.8, 5.2);
    let lightningTimer = 0;
    let lightningDuration = 0.65;
    let activeBolt: ReturnType<typeof createLightningSegments> | null = null;

    const initScene = (w: number, h: number) => {
      const areaFactor = Math.min(1.35, Math.max(0.55, (w * h) / (1280 * 720)));
      const isCompact = w < 640;

      if (activeBg === "snow") {
        const count = Math.round((isCompact ? 72 : 115) * areaFactor);
        snowFlakes = Array.from({ length: count }, () => {
          const depth = Math.random();
          return {
            x: Math.random() * w,
            y: Math.random() * h,
            r: 0.9 + depth * 2.5,
            vy: 16 + depth * 36,
            vx: randBetween(4, 14) * (0.4 + depth * 0.6),
            swayAmp: randBetween(8, 24) * (0.4 + depth * 0.6),
            swayFreq: randBetween(0.55, 1.35),
            phase: Math.random() * Math.PI * 2,
            alpha: 0.22 + depth * 0.62,
            depth,
          };
        });
      }

      if (activeBg === "rain" || activeBg === "storm") {
        const baseCount = activeBg === "storm" ? (isCompact ? 95 : 155) : isCompact ? 80 : 130;
        const count = Math.round(baseCount * areaFactor);
        rainDrops = Array.from({ length: count }, () => {
          const depth = Math.random();
          return {
            x: Math.random() * (w + 180) - 90,
            y: Math.random() * h,
            len: (activeBg === "storm" ? 18 : 14) + depth * 22,
            speed: (activeBg === "storm" ? 560 : 420) + depth * 360,
            width: 0.65 + depth * 0.85,
            alpha: (activeBg === "storm" ? 0.14 : 0.12) + depth * 0.26,
            depth,
          };
        });

        const rippleCount = Math.round((isCompact ? 7 : 12) * areaFactor);
        rainRipples = Array.from({ length: rippleCount }, () => ({
          x: Math.random() * w,
          y: randBetween(h * 0.8, h * 0.97),
          radius: Math.random() * 14,
          maxRadius: randBetween(12, 26),
          alpha: randBetween(0.08, 0.2),
          speed: randBetween(18, 30),
        }));

        if (activeBg === "storm") {
          stormClouds = Array.from({ length: 6 }, (_, idx) => ({
            x: (w / 5) * idx + randBetween(-60, 60),
            y: randBetween(h * 0.03, h * 0.22),
            rx: randBetween(w * 0.16, w * 0.28),
            ry: randBetween(42, 85),
            vx: randBetween(6, 15),
            alpha: randBetween(0.18, 0.34),
          }));
        }
      }

      if (activeBg === "wind") {
        const streamCount = isCompact ? 5 : 8;
        windStreams = Array.from({ length: streamCount }, (_, idx) => ({
          yBase: h * (0.14 + (idx / streamCount) * 0.72),
          speed: randBetween(110, 210),
          amp: randBetween(16, 36),
          freq: randBetween(0.0045, 0.0085),
          phase: Math.random() * Math.PI * 2,
          length: randBetween(w * 0.28, w * 0.48),
          xHead: Math.random() * (w + w * 0.5) - w * 0.25,
          alpha: randBetween(0.07, 0.16),
          lineWidth: randBetween(1, 1.9),
        }));

        const leafCount = Math.round((isCompact ? 18 : 30) * areaFactor);
        const hues = [
          "rgba(94, 234, 212, VAR)",
          "rgba(110, 231, 183, VAR)",
          "rgba(167, 243, 208, VAR)",
          "rgba(148, 163, 184, VAR)",
        ];
        breezeLeaves = Array.from({ length: leafCount }, () => ({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: randBetween(48, 105),
          vy: randBetween(-8, 18),
          size: randBetween(3.2, 6.2),
          angle: Math.random() * Math.PI * 2,
          spin: randBetween(-1.8, 1.8),
          flip: Math.random() * Math.PI * 2,
          flipSpeed: randBetween(1.4, 3.2),
          alpha: randBetween(0.24, 0.56),
          hue: hues[Math.floor(Math.random() * hues.length)],
        }));
      }

      if (activeBg === "fireflies") {
        const count = Math.round((isCompact ? 34 : 56) * areaFactor);
        fireflies = Array.from({ length: count }, (_, idx) => ({
          x: Math.random() * w,
          y: randBetween(h * 0.12, h * 0.96),
          vx: randBetween(-14, 14),
          vy: randBetween(-12, 10),
          radius: randBetween(1.6, 3.1),
          phase: Math.random() * Math.PI * 2,
          pulseSpeed: randBetween(0.9, 2.2),
          driftPhase: Math.random() * Math.PI * 2,
          warm: idx % 4 !== 0,
        }));
      }
    };

    const resize = () => {
      dpr = Math.min(
        window.devicePixelRatio || 1,
        window.innerWidth < 768 ? 1.5 : 2
      );
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width || window.innerWidth));
      height = Math.max(1, Math.floor(rect.height || window.innerHeight));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initScene(width, height);
    };

    const drawSnow = (dt: number) => {
      // Soft moonlight bloom
      const moonGrad = ctx.createRadialGradient(
        width * 0.82,
        height * 0.14,
        2,
        width * 0.82,
        height * 0.14,
        Math.min(width, height) * 0.36
      );
      moonGrad.addColorStop(0, "rgba(224, 242, 254, 0.10)");
      moonGrad.addColorStop(0.35, "rgba(186, 230, 253, 0.04)");
      moonGrad.addColorStop(1, "rgba(186, 230, 253, 0)");
      ctx.fillStyle = moonGrad;
      ctx.fillRect(0, 0, width, height);

      for (const flake of snowFlakes) {
        if (dt > 0) {
          flake.y += flake.vy * dt;
          flake.x +=
            (flake.vx +
              Math.sin(elapsed * flake.swayFreq + flake.phase) *
                flake.swayAmp) *
            dt;

          if (flake.y > height + 10) {
            flake.y = -10;
            flake.x = Math.random() * width;
          }
          if (flake.x > width + 14) flake.x = -14;
          if (flake.x < -14) flake.x = width + 14;
        }

        if (flake.depth > 0.65) {
          const halo = ctx.createRadialGradient(
            flake.x,
            flake.y,
            0,
            flake.x,
            flake.y,
            flake.r * 2.5
          );
          halo.addColorStop(0, `rgba(241, 245, 249, ${flake.alpha})`);
          halo.addColorStop(0.45, `rgba(186, 230, 253, ${flake.alpha * 0.45})`);
          halo.addColorStop(1, "rgba(186, 230, 253, 0)");
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(flake.x, flake.y, flake.r * 2.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = `rgba(226, 232, 240, ${flake.alpha})`;
          ctx.beginPath();
          ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    };

    const drawRainAndStorm = (dt: number, withStorm: boolean) => {
      const slantX = withStorm ? -0.22 : -0.14;

      if (withStorm) {
        // Drifting storm cloud layers
        for (const cloud of stormClouds) {
          if (dt > 0) {
            cloud.x += cloud.vx * dt;
            if (cloud.x - cloud.rx > width) {
              cloud.x = -cloud.rx;
            }
          }
          ctx.save();
          ctx.translate(cloud.x, cloud.y);
          ctx.scale(1, cloud.ry / cloud.rx);
          const cg = ctx.createRadialGradient(0, 0, 0, 0, 0, cloud.rx);
          cg.addColorStop(0, `rgba(15, 23, 42, ${cloud.alpha})`);
          cg.addColorStop(0.65, `rgba(15, 23, 42, ${cloud.alpha * 0.5})`);
          cg.addColorStop(1, "rgba(15, 23, 42, 0)");
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.arc(0, 0, cloud.rx, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Lightning timing & gentle double-flicker envelope
        if (dt > 0) {
          if (lightningTimer > 0) {
            lightningTimer = Math.max(0, lightningTimer - dt);
            if (lightningTimer === 0) activeBolt = null;
          } else {
            lightningCooldown -= dt;
            if (lightningCooldown <= 0) {
              activeBolt = createLightningSegments(width, height);
              lightningDuration = randBetween(0.55, 0.8);
              lightningTimer = lightningDuration;
              lightningCooldown = randBetween(5.5, 11.5);
              if (!embedded && typeof window !== "undefined") {
                window.dispatchEvent(
                  new CustomEvent(AMBIENT_LIGHTNING_FLASH_EVENT, {
                    detail: { intensity: randBetween(0.72, 1.0) },
                  })
                );
              }
            }
          }
        }

        if (activeBolt && lightningTimer > 0) {
          const p = 1 - lightningTimer / lightningDuration;
          // Primary peak at p~0.08, secondary dim flicker around p~0.34, gentle fadeout
          const pulse =
            p < 0.16
              ? Math.sin((p / 0.16) * Math.PI)
              : p > 0.28 && p < 0.5
                ? Math.sin(((p - 0.28) / 0.22) * Math.PI) * 0.58
                : Math.max(0, (1 - p) * 0.22);

          // Soft ambient cloud-sheet glow (kept subtle so it stays comfortable)
          const sheetGrad = ctx.createRadialGradient(
            activeBolt.originX,
            height * 0.12,
            10,
            activeBolt.originX,
            height * 0.18,
            Math.max(width, height) * 0.65
          );
          sheetGrad.addColorStop(0, `rgba(196, 181, 253, ${pulse * 0.18})`);
          sheetGrad.addColorStop(0.45, `rgba(129, 140, 248, ${pulse * 0.08})`);
          sheetGrad.addColorStop(1, "rgba(99, 102, 241, 0)");
          ctx.fillStyle = sheetGrad;
          ctx.fillRect(0, 0, width, height);

          // Crisp lightning bolt + outer aura
          ctx.save();
          ctx.lineCap = "round";
          ctx.lineJoin = "round";

          for (const seg of activeBolt.segments) {
            ctx.strokeStyle = `rgba(167, 139, 250, ${pulse * (seg.isBranch ? 0.28 : 0.48)})`;
            ctx.lineWidth = seg.width * 3.4;
            ctx.beginPath();
            ctx.moveTo(seg.x1, seg.y1);
            ctx.lineTo(seg.x2, seg.y2);
            ctx.stroke();

            ctx.strokeStyle = `rgba(248, 250, 252, ${pulse * (seg.isBranch ? 0.55 : 0.92)})`;
            ctx.lineWidth = seg.width;
            ctx.beginPath();
            ctx.moveTo(seg.x1, seg.y1);
            ctx.lineTo(seg.x2, seg.y2);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // Tapered raindrops
      for (const drop of rainDrops) {
        if (dt > 0) {
          drop.y += drop.speed * dt;
          drop.x += drop.speed * slantX * dt;
          if (drop.y > height + 30 || drop.x < -60) {
            drop.y = randBetween(-60, -10);
            drop.x = Math.random() * (width + 180);
          }
        }

        const xEnd = drop.x + drop.len * slantX;
        const yEnd = drop.y + drop.len;
        const grad = ctx.createLinearGradient(drop.x, drop.y, xEnd, yEnd);
        const rgb = withStorm ? "199, 210, 254" : "186, 230, 253";
        grad.addColorStop(0, `rgba(${rgb}, 0)`);
        grad.addColorStop(1, `rgba(${rgb}, ${drop.alpha})`);

        ctx.strokeStyle = grad;
        ctx.lineWidth = drop.width;
        ctx.beginPath();
        ctx.moveTo(drop.x, drop.y);
        ctx.lineTo(xEnd, yEnd);
        ctx.stroke();
      }

      // Subtle ground puddle ripples
      for (const ripple of rainRipples) {
        if (dt > 0) {
          ripple.radius += ripple.speed * dt;
          if (ripple.radius >= ripple.maxRadius) {
            ripple.radius = 0;
            ripple.x = Math.random() * width;
            ripple.y = randBetween(height * 0.8, height * 0.97);
            ripple.maxRadius = randBetween(12, 26);
          }
        }
        const progress = ripple.radius / ripple.maxRadius;
        const a = ripple.alpha * (1 - progress);
        if (a <= 0.005) continue;
        ctx.strokeStyle = withStorm
          ? `rgba(199, 210, 254, ${a})`
          : `rgba(147, 197, 253, ${a})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.ellipse(
          ripple.x,
          ripple.y,
          ripple.radius,
          ripple.radius * 0.28,
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();
      }
    };

    const drawWind = (dt: number) => {
      // Silky flowing wind currents
      for (const stream of windStreams) {
        if (dt > 0) {
          stream.xHead += stream.speed * dt;
          if (stream.xHead - stream.length > width + 80) {
            stream.xHead = -randBetween(40, width * 0.3);
            stream.yBase = randBetween(height * 0.12, height * 0.86);
          }
        }

        const xStart = stream.xHead - stream.length;
        const xEnd = stream.xHead;
        const grad = ctx.createLinearGradient(
          xStart,
          stream.yBase,
          xEnd,
          stream.yBase
        );
        grad.addColorStop(0, "rgba(153, 246, 228, 0)");
        grad.addColorStop(0.35, `rgba(153, 246, 228, ${stream.alpha * 0.7})`);
        grad.addColorStop(0.75, `rgba(204, 251, 241, ${stream.alpha})`);
        grad.addColorStop(1, "rgba(204, 251, 241, 0)");

        ctx.strokeStyle = grad;
        ctx.lineWidth = stream.lineWidth;
        ctx.lineCap = "round";
        ctx.beginPath();
        const segs = 22;
        for (let i = 0; i <= segs; i += 1) {
          const t = i / segs;
          const px = xStart + t * stream.length;
          const py =
            stream.yBase +
            Math.sin(px * stream.freq + stream.phase + elapsed * 0.9) *
              stream.amp +
            Math.cos(px * stream.freq * 0.55 - elapsed * 0.5) *
              (stream.amp * 0.35);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      // Drifting leaves / petals riding the breeze
      for (const leaf of breezeLeaves) {
        if (dt > 0) {
          leaf.x += leaf.vx * dt;
          leaf.y +=
            (leaf.vy + Math.sin(elapsed * 1.4 + leaf.x * 0.008) * 18) * dt;
          leaf.angle += leaf.spin * dt;
          leaf.flip += leaf.flipSpeed * dt;

          if (leaf.x > width + 24 || leaf.y > height + 24 || leaf.y < -24) {
            leaf.x = randBetween(-40, -10);
            leaf.y = randBetween(height * 0.05, height * 0.95);
          }
        }

        const scaleY = 0.32 + Math.abs(Math.cos(leaf.flip)) * 0.68;
        ctx.save();
        ctx.translate(leaf.x, leaf.y);
        ctx.rotate(leaf.angle);
        ctx.scale(1, scaleY);
        ctx.fillStyle = leaf.hue.replace("VAR", String(leaf.alpha));
        ctx.beginPath();
        ctx.moveTo(-leaf.size, 0);
        ctx.quadraticCurveTo(0, -leaf.size * 0.72, leaf.size, 0);
        ctx.quadraticCurveTo(0, leaf.size * 0.72, -leaf.size, 0);
        ctx.fill();
        ctx.restore();
      }
    };

    const drawFireflies = (dt: number) => {
      for (const fly of fireflies) {
        if (dt > 0) {
          const wanderAngle =
            elapsed * 0.45 + fly.driftPhase + Math.sin(elapsed * 0.3 + fly.phase);
          fly.vx += Math.cos(wanderAngle) * 10 * dt;
          fly.vy += Math.sin(wanderAngle * 1.1) * 9 * dt;

          const speed = Math.hypot(fly.vx, fly.vy);
          const maxSpeed = 24;
          if (speed > maxSpeed) {
            fly.vx = (fly.vx / speed) * maxSpeed;
            fly.vy = (fly.vy / speed) * maxSpeed;
          }

          fly.x += fly.vx * dt;
          fly.y += fly.vy * dt;

          if (fly.x < -20) fly.x = width + 20;
          if (fly.x > width + 20) fly.x = -20;
          if (fly.y < height * 0.08) fly.vy += 12 * dt;
          if (fly.y > height * 0.96) fly.vy -= 14 * dt;
        }

        const pulse =
          0.18 +
          0.82 * Math.pow((Math.sin(elapsed * fly.pulseSpeed + fly.phase) + 1) / 2, 1.8);

        const glowRadius = fly.radius * (5.2 + pulse * 3.8);
        const halo = ctx.createRadialGradient(
          fly.x,
          fly.y,
          0,
          fly.x,
          fly.y,
          glowRadius
        );
        if (fly.warm) {
          halo.addColorStop(0, `rgba(254, 249, 195, ${0.9 * pulse})`);
          halo.addColorStop(0.28, `rgba(250, 204, 21, ${0.42 * pulse})`);
          halo.addColorStop(1, "rgba(234, 179, 8, 0)");
        } else {
          halo.addColorStop(0, `rgba(236, 253, 245, ${0.85 * pulse})`);
          halo.addColorStop(0.28, `rgba(163, 230, 53, ${0.38 * pulse})`);
          halo.addColorStop(1, "rgba(132, 204, 22, 0)");
        }

        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(fly.x, fly.y, glowRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const renderFrame = (dt: number) => {
      ctx.clearRect(0, 0, width, height);
      if (activeBg === "snow") drawSnow(dt);
      else if (activeBg === "rain") drawRainAndStorm(dt, false);
      else if (activeBg === "storm") drawRainAndStorm(dt, true);
      else if (activeBg === "wind") drawWind(dt);
      else if (activeBg === "fireflies") drawFireflies(dt);
    };

    resize();
    renderFrame(0);

    const handleResize = () => {
      resize();
      renderFrame(0);
    };
    window.addEventListener("resize", handleResize);

    if (reducedMotionQuery.matches) {
      return () => {
        window.removeEventListener("resize", handleResize);
      };
    }

    const FRAME_INTERVAL_MS = 1000 / 30;
    const tick = (now: number) => {
      rafId = 0;
      if (document.visibilityState === "hidden") {
        return;
      }
      if (lastTime === 0 || now - lastTime >= FRAME_INTERVAL_MS) {
        const dt =
          lastTime === 0 ? 0.016 : Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;
        elapsed += dt;
        renderFrame(dt);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!rafId) {
        lastTime = 0;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    if (document.visibilityState !== "hidden") {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("resize", handleResize);
    };
  }, [activeBg, embedded]);

  if (activeBg === "off") return null;

  return (
    <div
      aria-hidden="true"
      className={`st-ambient-bg pointer-events-none select-none overflow-hidden ${
        embedded ? "absolute inset-0 z-0" : "fixed inset-0 -z-10"
      }`}
    >
      <div
        className="absolute inset-0 transition-opacity duration-500"
        style={{
          background: isLightMode
            ? LIGHT_BACKDROP_GRADIENTS[activeBg]
            : BACKDROP_GRADIENTS[activeBg],
        }}
      />
      <canvas
        ref={canvasRef}
        className={`absolute inset-0 h-full w-full ${
          isLightMode ? "opacity-55" : ""
        }`}
        style={
          isLightMode && activeBg !== "fireflies"
            ? { filter: "brightness(0.45) saturate(1.15)" }
            : undefined
        }
      />
      <div
        className="absolute inset-0"
        style={{
          background: isLightMode
            ? "radial-gradient(ellipse at 50% 42%, transparent 45%, rgba(203, 213, 225, 0.38) 100%)"
            : "radial-gradient(ellipse at 50% 42%, transparent 40%, rgba(4, 5, 10, 0.54) 100%)",
        }}
      />
    </div>
  );
}
