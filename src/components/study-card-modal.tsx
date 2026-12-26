"use client";

import { useEffect, useState } from "react";
import { useNotifications } from "@/components/notification-provider";

export type StudyCardSubject = {
  subject: string;
  seconds: number;
  color: string;
  timeRangeLabel?: string;
};

export type StudyCardDay = {
  day: string;
  seconds: number;
  color: string;
};

export type MonthlyWrappedData = {
  monthLabel: string;
  monthSeconds: number;
  activeDaysInMonth: number;
  totalDaysInMonth: number;
  peakFocusLabel: string | null;
  bestDaySeconds: number;
  topSubjects: StudyCardSubject[];
  studyBreakRatioLabel?: string | null;
  avgFocusScore?: number | null;
};

export type StudyCardData = {
  username: string | null;
  avatarUrl: string | null;
  todaySeconds: number;
  weekSeconds: number;
  dailyAvgSeconds: number;
  dailyGoalSeconds: number;
  currentStreak: number;
  longestStreak: number;
  unlockedIcons: string[];
  unlockedCount: number;
  totalBadges: number;
  todaySubjects: StudyCardSubject[];
  weekSubjects: StudyCardSubject[];
  weekDays: StudyCardDay[];
  todayTimeRangeLabel?: string | null;
  monthWrapped?: MonthlyWrappedData;
  locationSplit?: { home: number; coffee: number; library: number };
  avgFocusScore?: number | null;
  referralCode?: string | null;
};

type CardPeriod = "week" | "today" | "month";
type CardFormat = "story" | "square";
type CardTheme = "emerald" | "violet" | "amber" | "receipt";

const THEMES: Record<
  CardTheme,
  { label: string; accent: string; glowRgba: string; pillBg: string }
> = {
  emerald: {
    label: "Emerald",
    accent: "#10b981",
    glowRgba: "rgba(16, 185, 129, 0.22)",
    pillBg: "rgba(16, 185, 129, 0.14)",
  },
  violet: {
    label: "Violet",
    accent: "#8b5cf6",
    glowRgba: "rgba(139, 92, 246, 0.24)",
    pillBg: "rgba(139, 92, 246, 0.16)",
  },
  amber: {
    label: "Amber",
    accent: "#f59e0b",
    glowRgba: "rgba(245, 158, 11, 0.22)",
    pillBg: "rgba(245, 158, 11, 0.14)",
  },
  receipt: {
    label: "Receipt",
    accent: "#fafaf9",
    glowRgba: "rgba(255, 255, 255, 0.12)",
    pillBg: "rgba(24, 24, 27, 0.08)",
  },
};

const SITE_HOST = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://studyingtracker.com"
)
  .replace(/^https?:\/\//i, "")
  .replace(/\/+$/, "");

function formatDuration(totalSeconds: number) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h`;
  if (minutes > 0) return `${minutes}m`;
  if (safe > 0) return `${safe}s`;
  return "0m";
}

function formatCompact(totalSeconds: number) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (hours > 0 && minutes > 0) return `${hours}h${minutes}`;
  if (hours > 0) return `${hours}h`;
  if (minutes > 0) return `${minutes}m`;
  return `${safe}s`;
}

function getPeriodDateLabel(period: CardPeriod, monthLabel?: string) {
  const now = new Date();
  if (period === "month") {
    return `${(monthLabel || now.toLocaleDateString("en-US", { month: "long", year: "numeric" })).toUpperCase()} WRAPPED`;
  }
  if (period === "today") {
    return `TODAY · ${now
      .toLocaleDateString("en-US", { month: "short", day: "numeric" })
      .toUpperCase()}`;
  }

  const day = now.getDay();
  const daysSinceMonday = day === 0 ? 6 : day - 1;
  const mon = new Date(now);
  mon.setDate(now.getDate() - daysSinceMonday);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);

  const fmt = (d: Date) =>
    d
      .toLocaleDateString("en-US", { month: "short", day: "numeric" })
      .toUpperCase();
  return `THIS WEEK · ${fmt(mon)} – ${fmt(sun)}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function loadImageWithTimeout(
  src: string,
  timeoutMs = 2000
): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    img.onload = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(img);
      }
    };

    img.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(null);
      }
    };

    img.src = src;
  });
}

async function renderReceiptCanvas(
  data: StudyCardData,
  period: CardPeriod,
  format: CardFormat
): Promise<string> {
  const width = 1080;
  const height = format === "story" ? 1920 : 1080;
  const isStory = format === "story";

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const fontMono =
    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

  // Dark backdrop with subtle spotlight
  ctx.fillStyle = "#111113";
  ctx.fillRect(0, 0, width, height);

  // Paper receipt sheet centered
  const sheetW = isStory ? 840 : 760;
  const sheetX = (width - sheetW) / 2;
  const sheetY = isStory ? 110 : 54;
  const sheetH = height - sheetY * 2;
  const padX = sheetX + 58;
  const contentW = sheetW - 116;

  // Paper shadow
  ctx.save();
  ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
  ctx.fillRect(sheetX + 10, sheetY + 14, sheetW, sheetH);
  ctx.restore();

  // Off-white thermal paper
  ctx.fillStyle = "#fafaf9";
  ctx.fillRect(sheetX, sheetY, sheetW, sheetH);

  // Serrated edge triangles (top & bottom)
  const tooth = 24;
  ctx.fillStyle = "#111113";
  for (let x = sheetX; x < sheetX + sheetW; x += tooth) {
    ctx.beginPath();
    ctx.moveTo(x, sheetY);
    ctx.lineTo(x + tooth / 2, sheetY + 12);
    ctx.lineTo(x + tooth, sheetY);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, sheetY + sheetH);
    ctx.lineTo(x + tooth / 2, sheetY + sheetH - 12);
    ctx.lineTo(x + tooth, sheetY + sheetH);
    ctx.closePath();
    ctx.fill();
  }

  let y = sheetY + (isStory ? 92 : 66);
  const drawDashed = () => {
    ctx.save();
    ctx.strokeStyle = "#a1a1aa";
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(padX + contentW, y);
    ctx.stroke();
    ctx.restore();
    y += isStory ? 44 : 28;
  };

  ctx.fillStyle = "#18181b";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `800 ${isStory ? 44 : 34}px ${fontMono}`;
  ctx.fillText("STUDY RECEIPT", width / 2, y);
  y += isStory ? 46 : 34;

  ctx.fillStyle = "#52525b";
  ctx.font = `600 ${isStory ? 22 : 18}px ${fontMono}`;
  ctx.fillText(getPeriodDateLabel(period, data.monthWrapped?.monthLabel), width / 2, y);
  y += isStory ? 34 : 24;
  ctx.fillText(`STUDENT: ${data.username ? `@${data.username.toUpperCase()}` : "SCHOLAR"}`, width / 2, y);
  y += isStory ? 44 : 30;
  drawDashed();

  const subjects =
    period === "month" && data.monthWrapped
      ? data.monthWrapped.topSubjects
      : period === "today"
        ? data.todaySubjects
        : data.weekSubjects;
  const totalSecs =
    period === "month" && data.monthWrapped
      ? data.monthWrapped.monthSeconds
      : period === "today"
        ? data.todaySeconds
        : data.weekSeconds;

  // Column header
  ctx.fillStyle = "#71717a";
  ctx.font = `700 ${isStory ? 20 : 16}px ${fontMono}`;
  ctx.textAlign = "left";
  ctx.fillText("QTY  SUBJECT", padX, y);
  ctx.textAlign = "right";
  ctx.fillText("TIME", padX + contentW, y);
  y += isStory ? 42 : 28;

  const maxRows = isStory ? 7 : 5;
  const rows = subjects.slice(0, maxRows);
  if (rows.length === 0) {
    ctx.fillStyle = "#52525b";
    ctx.font = `600 ${isStory ? 24 : 18}px ${fontMono}`;
    ctx.textAlign = "center";
    ctx.fillText("NO SESSIONS RECORDED YET", width / 2, y + 10);
    y += isStory ? 56 : 40;
  } else {
    rows.forEach((item, idx) => {
      ctx.fillStyle = "#18181b";
      ctx.font = `700 ${isStory ? 26 : 20}px ${fontMono}`;
      ctx.textAlign = "left";
      ctx.fillText(
        truncateText(ctx, `0${idx + 1}   ${item.subject.toUpperCase()}`, contentW - 150),
        padX,
        y
      );
      ctx.textAlign = "right";
      ctx.fillText(formatDuration(item.seconds), padX + contentW, y);
      y += isStory ? 48 : 34;
    });
  }

  y += isStory ? 12 : 8;
  drawDashed();

  // TOTAL STUDIED
  ctx.fillStyle = "#18181b";
  ctx.font = `800 ${isStory ? 40 : 30}px ${fontMono}`;
  ctx.textAlign = "left";
  ctx.fillText("TOTAL STUDIED", padX, y);
  ctx.textAlign = "right";
  ctx.fillText(formatDuration(totalSecs), padX + contentW, y);
  y += isStory ? 58 : 42;

  const focusVal =
    data.monthWrapped?.avgFocusScore ?? data.avgFocusScore ?? null;
  const statsPairs: Array<[string, string]> = [
    ["STREAK", `${data.currentStreak} DAYS`],
    ["DAILY AVG", formatDuration(data.dailyAvgSeconds)],
  ];
  if (typeof focusVal === "number" && focusVal > 0) {
    statsPairs.push(["AVG FOCUS SCORE", `${Math.round(focusVal)}%`]);
  }
  if (data.locationSplit) {
    const { home, coffee, library } = data.locationSplit;
    if (home + coffee + library > 0) {
      const parts: string[] = [];
      if (home > 0) parts.push(`HOME ${home}`);
      if (coffee > 0) parts.push(`CAFE ${coffee}`);
      if (library > 0) parts.push(`LIB ${library}`);
      statsPairs.push(["SPOTS", parts.join(" · ")]);
    }
  }

  ctx.font = `600 ${isStory ? 23 : 18}px ${fontMono}`;
  for (const [label, value] of statsPairs) {
    ctx.fillStyle = "#52525b";
    ctx.textAlign = "left";
    ctx.fillText(label, padX, y);
    ctx.fillStyle = "#18181b";
    ctx.textAlign = "right";
    ctx.fillText(value, padX + contentW, y);
    y += isStory ? 38 : 28;
  }

  y += isStory ? 20 : 12;
  drawDashed();

  // Tilted ink stamp based on performance
  const stampLabel =
    typeof focusVal === "number" && focusVal >= 90
      ? "DEEP FLOW 90%+"
      : data.currentStreak >= 7
        ? "STREAK ON FIRE"
        : "LOCKED IN";
  const stampColor =
    typeof focusVal === "number" && focusVal >= 90
      ? "rgba(5, 150, 105, 0.72)"
      : data.currentStreak >= 7
        ? "rgba(217, 119, 6, 0.72)"
        : "rgba(37, 99, 235, 0.65)";

  ctx.save();
  ctx.translate(
    padX + contentW - (isStory ? 175 : 130),
    y + (isStory ? 18 : 10)
  );
  ctx.rotate(-0.14);
  ctx.strokeStyle = stampColor;
  ctx.fillStyle = stampColor;
  ctx.lineWidth = isStory ? 4 : 3;
  const sw = isStory ? 270 : 210;
  const sh = isStory ? 66 : 48;
  ctx.strokeRect(-sw / 2, -sh / 2, sw, sh);
  ctx.lineWidth = isStory ? 1.5 : 1.2;
  ctx.strokeRect(-sw / 2 + 6, -sh / 2 + 6, sw - 12, sh - 12);
  ctx.font = `800 ${isStory ? 22 : 16}px ${fontMono}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(stampLabel, 0, 1);
  ctx.restore();
  ctx.textBaseline = "alphabetic";

  // Bottom barcode
  const barTop = Math.min(
    sheetY + sheetH - (isStory ? 220 : 155),
    y + (isStory ? 56 : 36)
  );
  const barH = isStory ? 84 : 58;
  ctx.fillStyle = "#18181b";
  let bx = padX + 40;
  const barEnd = padX + contentW - 40;
  let seed = (Math.floor(totalSecs) + data.currentStreak * 13 + 7) >>> 0;
  while (bx < barEnd) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const w = 2 + (seed % 7);
    const gap = 3 + ((seed >>> 4) % 6);
    if (bx + w <= barEnd) {
      ctx.fillRect(bx, barTop, w, barH);
    }
    bx += w + gap;
  }

  ctx.fillStyle = "#52525b";
  ctx.font = `700 ${isStory ? 20 : 16}px ${fontMono}`;
  ctx.textAlign = "center";
  const footerLine = data.referralCode
    ? `INVITE CODE: ${data.referralCode} · ${SITE_HOST.toUpperCase()}`
    : `THANK YOU FOR STAYING LOCKED IN · ${SITE_HOST.toUpperCase()}`;
  ctx.fillText(footerLine, width / 2, barTop + barH + (isStory ? 44 : 30));

  return canvas.toDataURL("image/png");
}

async function renderCardCanvas(
  data: StudyCardData,
  period: CardPeriod,
  format: CardFormat,
  themeKey: CardTheme
): Promise<string> {
  if (themeKey === "receipt") {
    return renderReceiptCanvas(data, period, format);
  }
  const width = 1080;
  const height = format === "story" ? 1920 : 1080;
  const isStory = format === "story";
  const theme = THEMES[themeKey];

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const fontSans =
    'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const fontMono =
    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

  // Background & top-right ambient glow
  ctx.fillStyle = "#09090b";
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(
    width * 0.85,
    height * 0.12,
    40,
    width * 0.85,
    height * 0.12,
    isStory ? 850 : 620
  );
  glow.addColorStop(0, theme.glowRgba);
  glow.addColorStop(1, "rgba(9, 9, 11, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Subtle bottom-left secondary glow
  const glowBottom = ctx.createRadialGradient(
    width * 0.15,
    height * 0.92,
    30,
    width * 0.15,
    height * 0.92,
    520
  );
  glowBottom.addColorStop(0, "rgba(255, 255, 255, 0.045)");
  glowBottom.addColorStop(1, "rgba(9, 9, 11, 0)");
  ctx.fillStyle = glowBottom;
  ctx.fillRect(0, 0, width, height);

  // Outer card frame
  const padX = isStory ? 72 : 60;
  const padY = isStory ? 96 : 52;
  const innerW = width - padX * 2;
  const frameInset = isStory ? 34 : 26;

  drawRoundedRect(
    ctx,
    frameInset,
    frameInset,
    width - frameInset * 2,
    height - frameInset * 2,
    42
  );
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.lineWidth = 2;
  ctx.stroke();

  let cursorY = padY;

  // 1. Header: Brand badge + Period date pill
  ctx.font = `700 22px ${fontSans}`;
  const brandLabel = "STUDYTRACKER";
  const brandW = ctx.measureText(brandLabel).width + 64;
  drawRoundedRect(ctx, padX, cursorY, brandW, 48, 24);
  ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(padX + 26, cursorY + 24, 7, 0, Math.PI * 2);
  ctx.fillStyle = theme.accent;
  ctx.fill();

  ctx.fillStyle = "#f4f4f5";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(brandLabel, padX + 44, cursorY + 25);

  const dateLabel = getPeriodDateLabel(period, data.monthWrapped?.monthLabel);
  ctx.font = `600 20px ${fontSans}`;
  const dateW = ctx.measureText(dateLabel).width + 40;
  drawRoundedRect(ctx, padX + innerW - dateW, cursorY + 2, dateW, 44, 22);
  ctx.fillStyle = theme.pillBg;
  ctx.fill();
  ctx.fillStyle = theme.accent;
  ctx.textAlign = "center";
  ctx.fillText(dateLabel, padX + innerW - dateW / 2, cursorY + 24);

  cursorY += isStory ? 96 : 74;

  // 2. Identity Row: Avatar + @username + Streak pill
  const avatarSize = isStory ? 84 : 68;
  const displayName = data.username ? `@${data.username}` : "Student";
  const avatarImg = data.avatarUrl
    ? await loadImageWithTimeout(data.avatarUrl)
    : null;

  const avatarCx = padX + avatarSize / 2;
  const avatarCy = cursorY + avatarSize / 2;

  ctx.save();
  ctx.beginPath();
  ctx.arc(avatarCx, avatarCy, avatarSize / 2, 0, Math.PI * 2);
  ctx.clip();

  if (avatarImg) {
    const scale = Math.max(
      avatarSize / avatarImg.width,
      avatarSize / avatarImg.height
    );
    const drawW = avatarImg.width * scale;
    const drawH = avatarImg.height * scale;
    ctx.drawImage(
      avatarImg,
      avatarCx - drawW / 2,
      avatarCy - drawH / 2,
      drawW,
      drawH
    );
  } else {
    ctx.fillStyle = "#18181b";
    ctx.fillRect(padX, cursorY, avatarSize, avatarSize);
    ctx.fillStyle = theme.accent;
    ctx.font = `700 ${Math.round(avatarSize * 0.44)}px ${fontSans}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const initial = (data.username || "S")[0].toUpperCase();
    ctx.fillText(initial, avatarCx, avatarCy + 2);
  }
  ctx.restore();

  ctx.beginPath();
  ctx.arc(avatarCx, avatarCy, avatarSize / 2, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.lineWidth = 2;
  ctx.stroke();

  const textX = padX + avatarSize + 22;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${isStory ? 34 : 28}px ${fontSans}`;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(
    truncateText(ctx, displayName, innerW - avatarSize - 250),
    textX,
    avatarCy - 12
  );

  ctx.font = `500 ${isStory ? 22 : 19}px ${fontSans}`;
  ctx.fillStyle = "rgba(244, 244, 245, 0.55)";
  ctx.fillText(
    data.currentStreak > 0
      ? `🔥 ${data.currentStreak} day streak`
      : "Focused study session",
    textX,
    avatarCy + 18
  );

  cursorY += avatarSize + (isStory ? 54 : 32);

  // 3. Hero Stat Panel
  const heroTotalSeconds =
    period === "month"
      ? data.monthWrapped?.monthSeconds ?? data.weekSeconds
      : period === "week"
        ? data.weekSeconds
        : data.todaySeconds;
  const heroH = isStory ? 236 : 164;
  drawRoundedRect(ctx, padX, cursorY, innerW, heroH, 32);
  ctx.fillStyle = "#111113";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = `600 ${isStory ? 22 : 18}px ${fontSans}`;
  ctx.fillStyle = "rgba(244, 244, 245, 0.52)";
  ctx.fillText(
    period === "month"
      ? "TOTAL STUDIED THIS MONTH"
      : period === "week"
        ? "STUDIED THIS WEEK"
        : "STUDIED TODAY",
    padX + 40,
    cursorY + (isStory ? 38 : 26)
  );

  if (period === "today" && data.todayTimeRangeLabel) {
    ctx.textAlign = "right";
    ctx.font = `600 ${isStory ? 22 : 18}px ${fontMono}`;
    ctx.fillStyle = theme.accent;
    ctx.fillText(
      `🕒 ${data.todayTimeRangeLabel}`,
      padX + innerW - 40,
      cursorY + (isStory ? 38 : 26)
    );
    ctx.textAlign = "left";
  }

  ctx.font = `700 ${isStory ? 112 : 84}px ${fontMono}`;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(
    formatDuration(heroTotalSeconds),
    padX + 38,
    cursorY + (isStory ? 84 : 58)
  );

  cursorY += heroH + (isStory ? 36 : 24);

  // 4. Visual Panel (7-day bar chart for Week, Daily Goal bar for Today)
  if (period === "week") {
    const chartH = isStory ? 330 : 210;
    drawRoundedRect(ctx, padX, cursorY, innerW, chartH, 32);
    ctx.fillStyle = "#111113";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = `600 20px ${fontSans}`;
    ctx.fillStyle = "rgba(244, 244, 245, 0.52)";
    ctx.textBaseline = "top";
    ctx.fillText("DAILY BREAKDOWN", padX + 40, cursorY + 28);

    const maxSec = Math.max(...data.weekDays.map((d) => d.seconds), 1);
    const barAreaTop = cursorY + (isStory ? 96 : 74);
    const barAreaH = isStory ? 168 : 88;
    const barSlotW = (innerW - 80) / 7;
    const barW = isStory ? 54 : 46;

    data.weekDays.forEach((d, idx) => {
      const cx = padX + 40 + idx * barSlotW + barSlotW / 2;
      const barX = cx - barW / 2;
      const ratio = d.seconds > 0 ? Math.max(d.seconds / maxSec, 0.08) : 0;
      const fillH = Math.round(barAreaH * ratio);

      // Background track bar
      drawRoundedRect(ctx, barX, barAreaTop, barW, barAreaH, 12);
      ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
      ctx.fill();

      if (fillH > 0) {
        drawRoundedRect(
          ctx,
          barX,
          barAreaTop + barAreaH - fillH,
          barW,
          fillH,
          12
        );
        ctx.fillStyle = d.color || theme.accent;
        ctx.fill();

        ctx.font = `600 18px ${fontMono}`;
        ctx.fillStyle = "rgba(244, 244, 245, 0.78)";
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(
          formatCompact(d.seconds),
          cx,
          barAreaTop + barAreaH - fillH - 8
        );
      }

      ctx.font = `600 20px ${fontSans}`;
      ctx.fillStyle = "rgba(244, 244, 245, 0.55)";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(d.day, cx, barAreaTop + barAreaH + 14);
    });

    cursorY += chartH + (isStory ? 36 : 24);
  } else if (period === "month" && data.monthWrapped) {
    const wrappedH = isStory ? 200 : 140;
    const gap = 20;
    const tileW = (innerW - gap) / 2;

    const tiles = [
      {
        label: "ACTIVE DAYS",
        val: `${data.monthWrapped.activeDaysInMonth}/${data.monthWrapped.totalDaysInMonth}`,
      },
      {
        label: "PEAK FOCUS HOUR",
        val: data.monthWrapped.peakFocusLabel || "Anytime",
      },
    ];

    tiles.forEach((tile, i) => {
      const tx = padX + i * (tileW + gap);
      drawRoundedRect(ctx, tx, cursorY, tileW, wrappedH, 28);
      ctx.fillStyle = "#111113";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = `600 18px ${fontSans}`;
      ctx.fillStyle = "rgba(244, 244, 245, 0.52)";
      ctx.fillText(tile.label, tx + 30, cursorY + (isStory ? 34 : 24));

      ctx.font = `700 ${isStory ? 52 : 38}px ${fontMono}`;
      ctx.fillStyle = theme.accent;
      ctx.fillText(tile.val, tx + 30, cursorY + (isStory ? 84 : 62));

      if (i === 1) {
        const subMetric =
          data.monthWrapped?.avgFocusScore && data.monthWrapped.avgFocusScore > 0
            ? `Avg Focus ${data.monthWrapped.avgFocusScore}/100`
            : data.monthWrapped?.studyBreakRatioLabel || null;
        if (subMetric) {
          ctx.font = `500 ${isStory ? 20 : 16}px ${fontSans}`;
          ctx.fillStyle = "rgba(244, 244, 245, 0.58)";
          ctx.fillText(
            truncateText(ctx, subMetric, tileW - 60),
            tx + 30,
            cursorY + (isStory ? 148 : 106)
          );
        }
      }
    });

    cursorY += wrappedH + (isStory ? 36 : 24);
  } else {
    const goalH = isStory ? 190 : 140;
    const goalPct =
      data.dailyGoalSeconds > 0
        ? Math.min(
            Math.round((data.todaySeconds / data.dailyGoalSeconds) * 100),
            999
          )
        : 0;
    const barFillPct = Math.min(goalPct, 100) / 100;

    drawRoundedRect(ctx, padX, cursorY, innerW, goalH, 32);
    ctx.fillStyle = "#111113";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = `600 20px ${fontSans}`;
    ctx.fillStyle = "rgba(244, 244, 245, 0.52)";
    ctx.fillText("DAILY GOAL PROGRESS", padX + 40, cursorY + 30);

    ctx.textAlign = "right";
    ctx.font = `700 26px ${fontMono}`;
    ctx.fillStyle = theme.accent;
    ctx.fillText(
      `${goalPct}% · ${formatDuration(data.dailyGoalSeconds)}`,
      padX + innerW - 40,
      cursorY + 28
    );

    const trackY = cursorY + (isStory ? 104 : 78);
    drawRoundedRect(ctx, padX + 40, trackY, innerW - 80, 26, 13);
    ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
    ctx.fill();

    if (barFillPct > 0) {
      drawRoundedRect(
        ctx,
        padX + 40,
        trackY,
        Math.max(26, (innerW - 80) * barFillPct),
        26,
        13
      );
      ctx.fillStyle = theme.accent;
      ctx.fill();
    }

    cursorY += goalH + (isStory ? 36 : 24);
  }

  // 5. Top Subjects Panel
  const subjects = (
    period === "month"
      ? data.monthWrapped?.topSubjects ?? data.weekSubjects
      : period === "week"
        ? data.weekSubjects
        : data.todaySubjects
  ).slice(0, isStory ? 4 : 3);
  const subjectsBoxH = isStory ? 420 : 254;
  drawRoundedRect(ctx, padX, cursorY, innerW, subjectsBoxH, 32);
  ctx.fillStyle = "#111113";
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = `600 20px ${fontSans}`;
  ctx.fillStyle = "rgba(244, 244, 245, 0.52)";
  ctx.fillText("TOP SUBJECTS", padX + 40, cursorY + 28);

  if (subjects.length === 0) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `500 24px ${fontSans}`;
    ctx.fillStyle = "rgba(244, 244, 245, 0.35)";
    ctx.fillText(
      "Start a session to fill your card",
      padX + innerW / 2,
      cursorY + subjectsBoxH / 2 + 12
    );
  } else {
    const topMaxSec = Math.max(...subjects.map((s) => s.seconds), 1);
    const rowStep = isStory ? 84 : 62;
    let rowY = cursorY + (isStory ? 82 : 68);

    subjects.forEach((sub) => {
      // Color dot
      ctx.beginPath();
      ctx.arc(padX + 48, rowY + 14, 8, 0, Math.PI * 2);
      ctx.fillStyle = sub.color || theme.accent;
      ctx.fill();

      // Duration + optional Today Start → Finish range
      const durationText = formatDuration(sub.seconds);
      ctx.font = `700 ${isStory ? 26 : 22}px ${fontMono}`;
      const durationW = ctx.measureText(durationText).width;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(244, 244, 245, 0.85)";
      ctx.fillText(durationText, padX + innerW - 40, rowY + 15);

      let rangeReserveW = 0;
      if (period === "today" && sub.timeRangeLabel) {
        ctx.font = `500 ${isStory ? 20 : 17}px ${fontMono}`;
        ctx.fillStyle = "rgba(244, 244, 245, 0.52)";
        const rangeText = sub.timeRangeLabel;
        rangeReserveW = ctx.measureText(rangeText).width + 18;
        ctx.fillText(rangeText, padX + innerW - 40 - durationW - 18, rowY + 15);
      }

      // Subject name
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = `600 ${isStory ? 28 : 24}px ${fontSans}`;
      ctx.fillStyle = "#ffffff";
      ctx.fillText(
        truncateText(ctx, sub.subject, innerW - 260 - rangeReserveW),
        padX + 74,
        rowY + 15
      );

      // Progress track + fill
      const barY = rowY + (isStory ? 44 : 36);
      const barTrackW = innerW - 80;
      drawRoundedRect(ctx, padX + 40, barY, barTrackW, 10, 5);
      ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
      ctx.fill();

      const fillW = Math.max(12, barTrackW * (sub.seconds / topMaxSec));
      drawRoundedRect(ctx, padX + 40, barY, fillW, 10, 5);
      ctx.fillStyle = sub.color || theme.accent;
      ctx.fill();

      rowY += rowStep;
    });
  }

  cursorY += subjectsBoxH + (isStory ? 36 : 22);

  // 6. Bottom 3 KPI Boxes
  const kpiGap = 20;
  const kpiW = (innerW - kpiGap * 2) / 3;
  const kpiH = isStory ? 160 : 124;

  const kpis = [
    {
      label: "CURRENT STREAK",
      value: `${data.currentStreak}d 🔥`,
    },
    period === "week"
      ? {
          label: "DAILY AVG",
          value: formatDuration(data.dailyAvgSeconds),
        }
      : {
          label: "BEST STREAK",
          value: `${data.longestStreak}d`,
        },
    {
      label: "BADGES",
      value: `${data.unlockedCount}/${data.totalBadges}`,
    },
  ];

  kpis.forEach((item, index) => {
    const bx = padX + index * (kpiW + kpiGap);
    drawRoundedRect(ctx, bx, cursorY, kpiW, kpiH, 28);
    ctx.fillStyle = "#111113";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = `600 17px ${fontSans}`;
    ctx.fillStyle = "rgba(244, 244, 245, 0.48)";
    ctx.fillText(item.label, bx + 26, cursorY + (isStory ? 30 : 22));

    ctx.font = `700 ${isStory ? 40 : 32}px ${fontMono}`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(item.value, bx + 26, cursorY + (isStory ? 76 : 58));
  });

  // 7. Viral Footer Watermark
  const footerY = height - (isStory ? 96 : 62);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `600 22px ${fontSans}`;
  ctx.fillStyle = "rgba(244, 244, 245, 0.42)";
  ctx.fillText(`Track your study hours free · ${SITE_HOST}`, width / 2, footerY);

  return canvas.toDataURL("image/png");
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(",");
  const mimeMatch = header.match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : "image/png";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export default function StudyCardModal({
  open,
  onClose,
  data,
  initialPeriod = "week",
}: {
  open: boolean;
  onClose: () => void;
  data: StudyCardData;
  initialPeriod?: CardPeriod;
}) {
  const { toast } = useNotifications();
  const [period, setPeriod] = useState<CardPeriod>(initialPeriod);
  const [format, setFormat] = useState<CardFormat>("story");
  const [theme, setTheme] = useState<CardTheme>("emerald");
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [isRendering, setIsRendering] = useState(false);
  const [storySlide, setStorySlide] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    const renderPreview = async () => {
      await Promise.resolve();
      if (cancelled) return;
      setIsRendering(true);
      const url = await renderCardCanvas(data, period, format, theme);
      if (!cancelled) {
        setPreviewUrl(url);
        setIsRendering(false);
      }
    };

    void renderPreview();
    return () => {
      cancelled = true;
    };
  }, [open, data, period, format, theme]);

  if (!open) return null;

  const fileName = `studytracker-${period}-${format}.png`;

  const handleDownload = () => {
    if (!previewUrl) return;
    const a = document.createElement("a");
    a.href = previewUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast.success("Study card downloaded!", fileName);
  };

  const handleShare = async () => {
    if (!previewUrl) return;
    try {
      const blob = dataUrlToBlob(previewUrl);
      const file = new File([blob], fileName, { type: "image/png" });
      if (
        typeof navigator !== "undefined" &&
        navigator.share &&
        navigator.canShare?.({ files: [file] })
      ) {
        await navigator.share({
          files: [file],
          title: "My StudyTracker Card",
          text:
            period === "week"
              ? `Studied ${formatDuration(data.weekSeconds)} this week on StudyTracker!`
              : `Studied ${formatDuration(data.todaySeconds)} today on StudyTracker!`,
        });
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return;
      }
    }

    handleDownload();
  };

  const handleCopyImage = async () => {
    if (!previewUrl) return;
    try {
      if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
        const blob = dataUrlToBlob(previewUrl);
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": blob }),
        ]);
        toast.success("Card copied!", "Paste anywhere with Ctrl+V.");
        return;
      }
      toast.info(
        "Image copy unavailable in this browser",
        "Use Download PNG or Share instead."
      );
    } catch {
      toast.info(
        "Could not copy image directly",
        "Use Download PNG or Share instead."
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Shareable Study Card"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/12 bg-[#111113] pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-2xl"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold tracking-tight text-white">
              Share Study Card
            </h2>
            <p className="text-[11px] text-white/50">
              Post your progress to Stories, Discord, or WhatsApp.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Share Card modal"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-white/10 text-xs text-white/60 transition hover:border-white/25 hover:text-white"
          >
            ✕
          </button>
        </div>

        {/* Options Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0c0c0e] px-5 py-2.5">
          {/* Period */}
          <div className="inline-flex h-8 items-center rounded-lg border border-white/10 bg-[#09090b] p-0.5">
            {(
              [
                { id: "week", label: "This Week" },
                { id: "today", label: "Today" },
                ...(data.monthWrapped
                  ? ([{ id: "month", label: "✨ Wrapped" }] as const)
                  : []),
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`h-7 rounded-md px-2.5 text-[11px] font-semibold transition ${
                  period === opt.id
                    ? "bg-white text-black"
                    : "text-white/55 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Format */}
          <div className="inline-flex h-8 items-center rounded-lg border border-white/10 bg-[#09090b] p-0.5">
            {(
              [
                { id: "story", label: "Story 9:16" },
                { id: "square", label: "1:1" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFormat(opt.id)}
                className={`h-7 rounded-md px-2.5 text-[11px] font-semibold transition ${
                  format === opt.id
                    ? "bg-white text-black"
                    : "text-white/55 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Accent Theme Swatches + Labeled Study Receipt Pill */}
          <div className="flex items-center gap-1.5">
            {(["emerald", "violet", "amber"] as const).map((key) => (
              <button
                key={key}
                type="button"
                title={THEMES[key].label}
                aria-label={`${THEMES[key].label} theme`}
                onClick={() => setTheme(key)}
                className={`h-5 w-5 rounded-full transition ${
                  theme === key
                    ? "scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#0c0c0e]"
                    : "opacity-65 hover:opacity-100"
                }`}
                style={{ backgroundColor: THEMES[key].accent }}
              />
            ))}
            <button
              type="button"
              onClick={() => setTheme("receipt")}
              className={`ml-1 inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition ${
                theme === "receipt"
                  ? "border-white bg-[#fafaf9] text-[#18181b] shadow-sm"
                  : "border-white/15 bg-white/[0.05] text-white/75 hover:border-white/35 hover:text-white"
              }`}
            >
              <span aria-hidden="true">🧾</span>
              <span>Receipt</span>
            </button>
          </div>

          {period === "month" && data.monthWrapped && (
            <button
              type="button"
              onClick={() =>
                setStorySlide((prev) => (prev === null ? 0 : null))
              }
              className="h-7 rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
            >
              {storySlide === null ? "▶ Interactive Story" : "View Card PNG"}
            </button>
          )}
        </div>

        {/* Interactive 4-Slide Wrapped Deck OR Live Canvas Preview */}
        {period === "month" && data.monthWrapped && storySlide !== null ? (
          <div className="bg-[#09090b] p-5">
            <div className="mx-auto flex max-w-xs flex-col justify-between rounded-3xl border border-emerald-400/35 bg-gradient-to-br from-emerald-500/20 via-[#111113] to-[#09090b] p-5 text-left shadow-2xl min-h-[300px]">
              <div>
                <div className="flex gap-1.5">
                  {[0, 1, 2, 3].map((idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setStorySlide(idx)}
                      aria-label={`Slide ${idx + 1}`}
                      className={`h-1 flex-1 rounded-full transition ${
                        idx <= storySlide ? "bg-emerald-400" : "bg-white/20"
                      }`}
                    />
                  ))}
                </div>
                <p className="mt-4 text-[10px] font-semibold uppercase tracking-widest text-emerald-300">
                  {data.monthWrapped.monthLabel} Wrapped &middot; {storySlide + 1}/4
                </p>

                {storySlide === 0 && (
                  <div className="mt-4">
                    <h3 className="text-lg font-bold text-white">
                      Total Focus Put In
                    </h3>
                    <p className="mt-3 font-mono text-4xl font-extrabold text-emerald-300">
                      {formatDuration(data.monthWrapped.monthSeconds)}
                    </p>
                    <p className="mt-2 text-xs text-white/65">
                      {data.monthWrapped.activeDaysInMonth} of{" "}
                      {data.monthWrapped.totalDaysInMonth} days studied
                      {data.monthWrapped.bestDaySeconds > 0
                        ? ` · Best day ${formatDuration(data.monthWrapped.bestDaySeconds)}`
                        : "."}
                    </p>
                  </div>
                )}

                {storySlide === 1 && (
                  <div className="mt-4">
                    <h3 className="text-lg font-bold text-white">
                      Top Subjects
                    </h3>
                    <div className="mt-3 space-y-2">
                      {data.monthWrapped.topSubjects.slice(0, 3).map((s, idx) => (
                        <div
                          key={s.subject}
                          className="flex items-center justify-between rounded-xl border border-white/10 bg-black/35 px-3 py-2 text-xs"
                        >
                          <span className="truncate font-semibold text-white">
                            #{idx + 1} {s.subject}
                          </span>
                          <span className="font-mono text-emerald-300">
                            {formatDuration(s.seconds)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {storySlide === 2 && (
                  <div className="mt-4">
                    <h3 className="text-lg font-bold text-white">
                      Streak &amp; Peak Hour
                    </h3>
                    <p className="mt-3 text-2xl font-bold text-white">
                      {data.currentStreak}d 🔥 Current Streak
                    </p>
                    <p className="mt-2 text-xs text-white/70">
                      Peak focus window:{" "}
                      <span className="font-semibold text-emerald-200">
                        {data.monthWrapped.peakFocusLabel || "Evening Focus"}
                      </span>
                    </p>
                  </div>
                )}

                {storySlide === 3 && (
                  <div className="mt-4">
                    <h3 className="text-lg font-bold text-white">
                      Ready to Share!
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-white/70">
                      Switch back to the 9:16 PNG Card below to download, copy, or post your monthly Wrapped recap.
                    </p>
                    <button
                      type="button"
                      onClick={() => setStorySlide(null)}
                      className="mt-4 h-9 w-full rounded-xl bg-emerald-400 text-xs font-bold text-black hover:bg-emerald-300"
                    >
                      Open 9:16 Share Card &rarr;
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={storySlide === 0}
                  onClick={() => setStorySlide((prev) => Math.max(0, (prev ?? 0) - 1))}
                  className="h-8 rounded-lg border border-white/15 px-3 text-xs text-white/75 disabled:opacity-35"
                >
                  &larr; Prev
                </button>
                <button
                  type="button"
                  onClick={() =>
                    storySlide < 3
                      ? setStorySlide(storySlide + 1)
                      : setStorySlide(null)
                  }
                  className="h-8 rounded-lg bg-white px-3.5 text-xs font-semibold text-black"
                >
                  {storySlide < 3 ? "Next →" : "Finish"}
                </button>
              </div>
            </div>
          </div>
        ) : (
        <div className="flex items-center justify-center bg-[#09090b] px-5 py-4">
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt="Shareable StudyTracker card preview"
              className={`max-h-[46vh] w-auto rounded-2xl border border-white/10 shadow-2xl transition ${
                isRendering ? "opacity-60" : "opacity-100"
              }`}
            />
          ) : (
            <div className="flex h-64 w-full items-center justify-center rounded-2xl border border-white/[0.08] bg-[#111113]">
              <p className="text-xs text-white/45">Generating study card...</p>
            </div>
          )}
        </div>
        )}

        {/* Action Buttons */}
        <div className="grid grid-cols-3 gap-2 border-t border-white/[0.08] px-5 py-3.5">
          <button
            type="button"
            disabled={!previewUrl}
            onClick={handleShare}
            className="h-10 rounded-xl bg-white text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-40"
          >
            Share
          </button>

          <button
            type="button"
            disabled={!previewUrl}
            onClick={handleDownload}
            className="h-10 rounded-xl border border-white/15 bg-[#09090b] text-xs font-semibold text-white transition hover:border-white/30 disabled:opacity-40"
          >
            Download PNG
          </button>

          <button
            type="button"
            disabled={!previewUrl}
            onClick={handleCopyImage}
            className="h-10 rounded-xl border border-white/15 bg-[#09090b] text-xs font-medium text-white/80 transition hover:border-white/30 hover:text-white disabled:opacity-40"
          >
            Copy Image
          </button>
        </div>
      </div>
    </div>
  );
}
