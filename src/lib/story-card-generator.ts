import { formatTimeRange } from "@/lib/session-time-range";

export interface StoryCardInput {
  subject: string;
  subjectColor: string;
  durationSeconds: number;
  modeLabel: string;
  gradeCode: string;
  gradeLabel: string;
  gradeAccentColor: string;
  focusPurityPercent: number;
  focusScore?: number;
  todayStudySeconds: number;
  goalPercentAfter: number;
  sessionsTodayCount: number;
  startedAtIso?: string;
  completedAtIso: string;
  dayFirstStartIso?: string | null;
  dayLastFinishIso?: string | null;
  reflectionTags?: string[];
  pauseCount?: number | null;
}

function formatDurationHero(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return s > 0 && m < 10 ? `${m}m ${s}s` : `${m}m`;
  return `${s}s`;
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

function normalizeHex(hex: string | undefined, fallback = "#10b981"): string {
  if (!hex || typeof hex !== "string") return fallback;
  const trimmed = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  return fallback;
}

export async function renderStoryCardCanvas(
  input: StoryCardInput
): Promise<HTMLCanvasElement> {
  const width = 1080;
  const height = 1920;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context is not available.");
  }

  const subjectColor = normalizeHex(input.subjectColor, "#10b981");
  const gradeAccent = normalizeHex(input.gradeAccentColor, "#34d399");

  // 1. Deep dark vertical background gradient
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, "#08090c");
  bg.addColorStop(0.5, "#0b0d12");
  bg.addColorStop(1, "#07080a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle ambient glow synced to subject color at top
  const topGlow = ctx.createRadialGradient(
    width * 0.5,
    height * 0.24,
    20,
    width * 0.5,
    height * 0.24,
    620
  );
  topGlow.addColorStop(0, `${subjectColor}33`);
  topGlow.addColorStop(0.55, `${subjectColor}10`);
  topGlow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, width, height);

  // Bottom emerald accent glow
  const bottomGlow = ctx.createRadialGradient(
    width * 0.5,
    height * 0.86,
    20,
    width * 0.5,
    height * 0.86,
    540
  );
  bottomGlow.addColorStop(0, "rgba(16, 185, 129, 0.16)");
  bottomGlow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = bottomGlow;
  ctx.fillRect(0, 0, width, height);

  // Outer card frame stroke
  drawRoundedRect(ctx, 48, 48, width - 96, height - 96, 56);
  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // 2. Top Brand Header
  ctx.fillStyle = "rgba(16, 185, 129, 0.16)";
  drawRoundedRect(ctx, 96, 112, 56, 56, 16);
  ctx.fill();
  ctx.strokeStyle = "rgba(52, 211, 153, 0.45)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Stopwatch icon glyph inside badge
  ctx.strokeStyle = "#34d399";
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(124, 142, 14, 0, Math.PI * 2);
  ctx.moveTo(124, 142);
  ctx.lineTo(124, 133);
  ctx.moveTo(124, 142);
  ctx.lineTo(131, 146);
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 32px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.textBaseline = "middle";
  ctx.fillText("StudyTracker", 172, 140);

  const dateText = (() => {
    const d = new Date(input.completedAtIso);
    if (Number.isNaN(d.getTime())) return "Today";
    return d.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  })();
  ctx.fillStyle = "rgba(255,255,255,0.5)";
  ctx.font = "600 26px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText(dateText, width - 96, 140);
  ctx.textAlign = "left";

  // 3. Subject Pill & Mode Pill centered
  const subjectText = input.subject.slice(0, 28);
  ctx.font = "700 32px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  const subjMetrics = ctx.measureText(subjectText);
  const pillWidth = Math.min(width - 180, subjMetrics.width + 116);
  const pillX = (width - pillWidth) / 2;
  const pillY = 300;

  drawRoundedRect(ctx, pillX, pillY, pillWidth, 68, 34);
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.fill();
  ctx.strokeStyle = `${subjectColor}66`;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Subject dot
  ctx.fillStyle = subjectColor;
  ctx.beginPath();
  ctx.arc(pillX + 38, pillY + 34, 10, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.fillText(subjectText, pillX + 64, pillY + 35, pillWidth - 90);

  // Mode label above duration
  ctx.fillStyle = "rgba(255,255,255,0.52)";
  ctx.font = "600 26px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(input.modeLabel.toUpperCase(), width / 2, 430);

  // 4. Hero Study Duration
  const heroDuration = formatDurationHero(input.durationSeconds);
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 168px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(heroDuration, width / 2, 575);

  ctx.fillStyle = "rgba(52, 211, 153, 0.9)";
  ctx.font = "700 28px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("SESSION COMPLETED", width / 2, 680);

  const completedMs = Date.parse(input.completedAtIso);
  const resolvedStartIso =
    input.startedAtIso ??
    (Number.isFinite(completedMs)
      ? new Date(
          completedMs - Math.max(0, input.durationSeconds) * 1000
        ).toISOString()
      : undefined);
  const sessionTimeRange = formatTimeRange(
    resolvedStartIso,
    input.completedAtIso
  );
  if (sessionTimeRange) {
    ctx.fillStyle = "rgba(255, 255, 255, 0.68)";
    ctx.font =
      "600 26px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
    ctx.fillText(`🕒 ${sessionTimeRange}`, width / 2, 730);
  }

  // 5. Grade & Focus Purity Glass Card
  const cardX = 96;
  const cardY = 780;
  const cardW = width - 192;
  const cardH = 380;

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.fillStyle = "rgba(255,255,255,0.04)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.1)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Grade badge circle
  ctx.fillStyle = `${gradeAccent}24`;
  drawRoundedRect(ctx, cardX + 44, cardY + 44, 116, 116, 28);
  ctx.fill();
  ctx.strokeStyle = `${gradeAccent}88`;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = gradeAccent;
  ctx.font = "800 58px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(input.gradeCode, cardX + 102, cardY + 104);

  // Grade label & purity
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 40px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(input.gradeLabel, cardX + 190, cardY + 84);

  const pauseSuffix =
    typeof input.pauseCount === "number" && Number.isFinite(input.pauseCount)
      ? ` · ${input.pauseCount === 0 ? "0 pauses" : `${input.pauseCount} pause${input.pauseCount === 1 ? "" : "s"}`}`
      : "";
  const purityLine =
    typeof input.focusScore === "number"
      ? `${Math.round(input.focusPurityPercent)}% Focus Purity · ${Math.round(input.focusScore)} Focus Score${pauseSuffix}`
      : `${Math.round(input.focusPurityPercent)}% Focus Purity${pauseSuffix}`;
  ctx.fillStyle = "rgba(255,255,255,0.62)";
  ctx.font = "600 28px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(purityLine, cardX + 190, cardY + 134);

  // Daily Goal progress bar inside card
  const barX = cardX + 44;
  const barY = cardY + 235;
  const barW = cardW - 88;
  const clampedPct = Math.max(0, Math.min(100, Math.round(input.goalPercentAfter)));

  ctx.fillStyle = "rgba(255,255,255,0.68)";
  ctx.font = "600 26px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("Daily Goal Progress", barX, barY);

  ctx.textAlign = "right";
  ctx.fillStyle = "#34d399";
  ctx.font = "700 28px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(`${clampedPct}%`, barX + barW, barY);
  ctx.textAlign = "left";

  drawRoundedRect(ctx, barX, barY + 34, barW, 24, 12);
  ctx.fillStyle = "rgba(255,255,255,0.08)";
  ctx.fill();

  if (clampedPct > 0) {
    const fillW = Math.max(24, (barW * clampedPct) / 100);
    drawRoundedRect(ctx, barX, barY + 34, fillW, 24, 12);
    const barGrad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    barGrad.addColorStop(0, subjectColor);
    barGrad.addColorStop(1, "#34d399");
    ctx.fillStyle = barGrad;
    ctx.fill();
  }

  // 6. Two Compact Metric Tiles
  const tileY = 1205;
  const tileGap = 28;
  const tileW = (cardW - tileGap) / 2;
  const tileH = 200;

  const tiles = [
    {
      label: "TODAY'S TOTAL",
      value: formatDurationHero(input.todayStudySeconds),
    },
    {
      label: "SESSIONS TODAY",
      value: String(Math.max(1, input.sessionsTodayCount)),
    },
  ];

  const dayTimeRange = formatTimeRange(
    input.dayFirstStartIso,
    input.dayLastFinishIso
  );

  tiles.forEach((tile, idx) => {
    const tx = cardX + idx * (tileW + tileGap);
    drawRoundedRect(ctx, tx, tileY, tileW, tileH, 32);
    ctx.fillStyle = "rgba(255,255,255,0.035)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.09)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "rgba(255,255,255,0.5)";
    ctx.font = "700 22px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(tile.label, tx + 36, tileY + 52);

    ctx.fillStyle = "#ffffff";
    ctx.font = "800 56px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(tile.value, tx + 36, tileY + 118);

    if (idx === 0 && dayTimeRange) {
      ctx.fillStyle = "rgba(52, 211, 153, 0.85)";
      ctx.font =
        "600 21px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
      ctx.fillText(dayTimeRange, tx + 36, tileY + 168);
    }
  });

  // 7. Optional Reflection Tags Row
  if (input.reflectionTags && input.reflectionTags.length > 0) {
    const tagsLabel = input.reflectionTags
      .slice(0, 3)
      .map((t) => `#${t}`)
      .join("   ");
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    ctx.font = "600 28px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(tagsLabel, width / 2, 1495);
    ctx.textAlign = "left";
  }

  // 8. Footer CTA
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 32px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("Track Deep Focus With Friends", width / 2, 1690);

  ctx.fillStyle = "rgba(52, 211, 153, 0.9)";
  ctx.font = "600 26px system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText(
    "Web · iPhone & Android · studyingtracker.com",
    width / 2,
    1745
  );
  ctx.textAlign = "left";

  return canvas;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Could not encode PNG image."));
        return;
      }
      resolve(blob);
    }, "image/png");
  });
}

export async function shareOrDownloadStoryCard(
  input: StoryCardInput
): Promise<"shared" | "downloaded"> {
  const canvas = await renderStoryCardCanvas(input);
  const blob = await canvasToPngBlob(canvas);
  const slug = input.subject
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24);
  const filename = `studytracker-${slug || "session"}-story.png`;
  const file = new File([blob], filename, { type: "image/png" });

  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function"
  ) {
    try {
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `${input.subject} — ${formatDurationHero(input.durationSeconds)} on StudyTracker`,
          text: "Logged a focus block on StudyTracker",
          files: [file],
        });
        return "shared";
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw err;
      }
      // Fall through to direct download
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return "downloaded";
}
