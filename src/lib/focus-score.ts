export const ULTRADIAN_WARMUP_END_MIN = 20;
export const ULTRADIAN_ACTIVE_END_MIN = 60;
export const ULTRADIAN_DEEP_BENCHMARK_MIN = 90;
export const PLANNED_BREAK_GRACE_MINUTES = 60;
export const EARLY_SWITCH_PENALTY_POINTS = 5;
export const MAX_EARLY_SWITCH_PENALTY_POINTS = 35;

export const ULTRADIAN_BENCHMARK_WEIGHTED_MIN =
  ULTRADIAN_WARMUP_END_MIN * 0.6 +
  (ULTRADIAN_ACTIVE_END_MIN - ULTRADIAN_WARMUP_END_MIN) * 1.0 +
  (ULTRADIAN_DEEP_BENCHMARK_MIN - ULTRADIAN_ACTIVE_END_MIN) * 1.25; // 89.5

export const ULTRADIAN_BENCHMARK_RATE =
  ULTRADIAN_BENCHMARK_WEIGHTED_MIN / ULTRADIAN_DEEP_BENCHMARK_MIN; // ~0.99444

export type UltradianZone = "warm_up" | "active" | "deep_flow";

export type WeightedFocusScoreResult = {
  score: number;
  label: string;
  weightedMinutes: number;
  rawMinutes: number;
  longestBlockMinutes: number;
  earlySwitches: number;
  plannedBreaks: number;
  penaltyPoints: number;
  currentBlockMinutes: number;
  currentZone: UltradianZone;
  currentMultiplier: 0.6 | 1 | 1.25;
};

/**
 * Computes weighted study minutes for a single uninterrupted block using the
 * 90-minute ultradian curve:
 *  - Minutes  1–20: 0.6x (warm-up / ramp-up)
 *  - Minutes 21–60: 1.0x (active focus)
 *  - Minutes 61–90+: 1.25x (deep flow)
 */
export function computeUltradianWeightedMinutes(blockMinutes: number): number {
  const m = Math.max(0, Number.isFinite(blockMinutes) ? blockMinutes : 0);
  const warmUp = Math.min(m, ULTRADIAN_WARMUP_END_MIN) * 0.6;
  const active =
    Math.max(
      0,
      Math.min(m, ULTRADIAN_ACTIVE_END_MIN) - ULTRADIAN_WARMUP_END_MIN
    ) * 1.0;
  const deepFlow = Math.max(0, m - ULTRADIAN_ACTIVE_END_MIN) * 1.25;
  return warmUp + active + deepFlow;
}

export function getUltradianZone(blockMinutes: number): {
  zone: UltradianZone;
  multiplier: 0.6 | 1 | 1.25;
  label: string;
} {
  const m = Math.max(0, Number.isFinite(blockMinutes) ? blockMinutes : 0);
  if (m >= ULTRADIAN_ACTIVE_END_MIN) {
    return { zone: "deep_flow", multiplier: 1.25, label: "Deep Flow" };
  }
  if (m >= ULTRADIAN_WARMUP_END_MIN) {
    return { zone: "active", multiplier: 1, label: "Active Focus" };
  }
  return { zone: "warm_up", multiplier: 0.6, label: "Warm-Up" };
}

/**
 * Evaluates a break or context switch taken after `blockSeconds` of
 * uninterrupted studying. Breaks after >= 60 minutes are treated as
 * planned recovery with zero switch penalty.
 */
export function evaluateBreakSwitch(blockSeconds: number): {
  isEarlySwitch: boolean;
  isPlannedBreak: boolean;
  penaltyPoints: number;
} {
  const safe = Math.max(0, Math.floor(Number(blockSeconds) || 0));
  if (safe >= PLANNED_BREAK_GRACE_MINUTES * 60) {
    return {
      isEarlySwitch: false,
      isPlannedBreak: true,
      penaltyPoints: 0,
    };
  }
  if (safe > 0) {
    return {
      isEarlySwitch: true,
      isPlannedBreak: false,
      penaltyPoints: EARLY_SWITCH_PENALTY_POINTS,
    };
  }
  return {
    isEarlySwitch: false,
    isPlannedBreak: false,
    penaltyPoints: 0,
  };
}

function getFocusLabel(score: number): string {
  if (score >= 90) return "Deep Flow";
  if (score >= 75) return "Locked In";
  if (score >= 55) return "Solid Focus";
  return "Warm-Up";
}

/**
 * Computes a normalized 0–100% weighted Focus Score for a session using
 * uninterrupted 90-minute ultradian blocks, early context-switch penalties
 * (-5 pts per switch before 60m), planned-break grace periods (0 penalty at >=60m),
 * and optional distraction drag when Screen Time Guard tracks off-task time.
 */
export function computeSessionFocusScore({
  durationSeconds,
  blockDurationsSeconds,
  earlySwitches = 0,
  plannedBreaks = 0,
  distractingSeconds = 0,
  distractionTracked = false,
}: {
  durationSeconds: number;
  blockDurationsSeconds?: number[];
  earlySwitches?: number;
  plannedBreaks?: number;
  distractingSeconds?: number;
  distractionTracked?: boolean;
}): WeightedFocusScoreResult {
  const safeDuration = Math.max(0, Number(durationSeconds) || 0);
  const cleanedBlocks = Array.isArray(blockDurationsSeconds)
    ? blockDurationsSeconds
        .map((s) => Math.max(0, Number(s) || 0))
        .filter((s) => s > 0)
    : [];

  const blocks =
    cleanedBlocks.length > 0
      ? cleanedBlocks
      : safeDuration > 0
        ? [safeDuration]
        : [];

  let totalRawSeconds = 0;
  let totalWeightedMinutes = 0;
  let maxBlockSeconds = 0;

  for (const blockSec of blocks) {
    totalRawSeconds += blockSec;
    totalWeightedMinutes += computeUltradianWeightedMinutes(blockSec / 60);
    if (blockSec > maxBlockSeconds) {
      maxBlockSeconds = blockSec;
    }
  }

  const rawMinutes = totalRawSeconds / 60;
  const longestBlockMinutes = Math.round(maxBlockSeconds / 60);
  const currentBlockSeconds =
    blocks.length > 0 ? blocks[blocks.length - 1] : 0;
  const currentBlockMinutes = Math.floor(currentBlockSeconds / 60);
  const zoneInfo = getUltradianZone(currentBlockMinutes);

  const safeEarlySwitches = Math.max(0, Math.floor(Number(earlySwitches) || 0));
  const safePlannedBreaks = Math.max(0, Math.floor(Number(plannedBreaks) || 0));
  const penaltyPoints = Math.min(
    MAX_EARLY_SWITCH_PENALTY_POINTS,
    safeEarlySwitches * EARLY_SWITCH_PENALTY_POINTS
  );

  if (rawMinutes <= 0) {
    return {
      score: 0,
      label: "Warm-Up",
      weightedMinutes: 0,
      rawMinutes: 0,
      longestBlockMinutes: 0,
      earlySwitches: safeEarlySwitches,
      plannedBreaks: safePlannedBreaks,
      penaltyPoints,
      currentBlockMinutes: 0,
      currentZone: zoneInfo.zone,
      currentMultiplier: zoneInfo.multiplier,
    };
  }

  const efficiencyPct =
    (totalWeightedMinutes / rawMinutes / ULTRADIAN_BENCHMARK_RATE) * 100;

  const distractionDrag =
    distractionTracked && safeDuration > 0 && distractingSeconds > 0
      ? Math.min(30, Math.round((distractingSeconds / safeDuration) * 30))
      : 0;

  const score = Math.max(
    0,
    Math.min(100, Math.round(efficiencyPct - penaltyPoints - distractionDrag))
  );

  return {
    score,
    label: getFocusLabel(score),
    weightedMinutes: Math.round(totalWeightedMinutes * 10) / 10,
    rawMinutes: Math.round(rawMinutes * 10) / 10,
    longestBlockMinutes,
    earlySwitches: safeEarlySwitches,
    plannedBreaks: safePlannedBreaks,
    penaltyPoints,
    currentBlockMinutes,
    currentZone: zoneInfo.zone,
    currentMultiplier: zoneInfo.multiplier,
  };
}

export function computeDailyWeightedFocusSummary({
  priorSessionBlocksSeconds = [],
  completedSessionBlocksSeconds = [],
  currentBlockSeconds = 0,
  earlySwitches = 0,
  plannedBreaks = 0,
  distractingSeconds = 0,
  distractionTracked = false,
}: {
  priorSessionBlocksSeconds?: number[];
  completedSessionBlocksSeconds?: number[];
  currentBlockSeconds?: number;
  earlySwitches?: number;
  plannedBreaks?: number;
  distractingSeconds?: number;
  distractionTracked?: boolean;
}): WeightedFocusScoreResult {
  const blocks = [
    ...priorSessionBlocksSeconds,
    ...completedSessionBlocksSeconds,
    ...(currentBlockSeconds > 0 ? [currentBlockSeconds] : []),
  ].filter((s) => Number.isFinite(s) && s > 0);

  const totalSeconds = blocks.reduce((sum, s) => sum + s, 0);
  const result = computeSessionFocusScore({
    durationSeconds: totalSeconds,
    blockDurationsSeconds: blocks,
    earlySwitches,
    plannedBreaks,
    distractingSeconds,
    distractionTracked,
  });

  const liveBlockMins = Math.floor(Math.max(0, currentBlockSeconds) / 60);
  const liveZone = getUltradianZone(liveBlockMins);

  return {
    ...result,
    currentBlockMinutes: liveBlockMins,
    currentZone: liveZone.zone,
    currentMultiplier: liveZone.multiplier,
  };
}
