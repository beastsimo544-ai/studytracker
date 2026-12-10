export type GoalColorTier = {
  ratio: number;
  pct: number;
  label: string;
  pillBg: string;
  pillBorder: string;
  pillText: string;
  cellBg: string;
  cellBorder: string;
  barColor: string;
  metGoal: boolean;
};

export const GOAL_COLOR_SCALE_SWATCHES = [
  "#f43f5e",
  "#f97316",
  "#f59e0b",
  "#84cc16",
  "#10b981",
] as const;

export function getGoalProgressColor(
  seconds: number,
  dailyGoalSeconds: number
): GoalColorTier {
  const safeGoal = Math.max(60, dailyGoalSeconds || 7200);
  const ratio = Math.max(0, seconds / safeGoal);
  const pct = Math.round(ratio * 100);

  if (ratio < 0.25) {
    return {
      ratio,
      pct,
      label: "Far from goal",
      pillBg: "rgba(244, 63, 94, 0.20)",
      pillBorder: "rgba(244, 63, 94, 0.45)",
      pillText: "#fda4af",
      cellBg: "rgba(244, 63, 94, 0.06)",
      cellBorder: "rgba(244, 63, 94, 0.22)",
      barColor: "#f43f5e",
      metGoal: false,
    };
  }

  if (ratio < 0.5) {
    return {
      ratio,
      pct,
      label: "Building up",
      pillBg: "rgba(249, 115, 22, 0.20)",
      pillBorder: "rgba(249, 115, 22, 0.45)",
      pillText: "#fdba74",
      cellBg: "rgba(249, 115, 22, 0.06)",
      cellBorder: "rgba(249, 115, 22, 0.22)",
      barColor: "#f97316",
      metGoal: false,
    };
  }

  if (ratio < 0.75) {
    return {
      ratio,
      pct,
      label: "Getting close",
      pillBg: "rgba(245, 158, 11, 0.20)",
      pillBorder: "rgba(245, 158, 11, 0.45)",
      pillText: "#fcd34d",
      cellBg: "rgba(245, 158, 11, 0.06)",
      cellBorder: "rgba(245, 158, 11, 0.22)",
      barColor: "#f59e0b",
      metGoal: false,
    };
  }

  if (ratio < 1) {
    return {
      ratio,
      pct,
      label: "Almost there",
      pillBg: "rgba(132, 204, 22, 0.20)",
      pillBorder: "rgba(132, 204, 22, 0.48)",
      pillText: "#bef264",
      cellBg: "rgba(132, 204, 22, 0.07)",
      cellBorder: "rgba(132, 204, 22, 0.25)",
      barColor: "#84cc16",
      metGoal: false,
    };
  }

  return {
    ratio,
    pct,
    label: "Goal met",
    pillBg: "rgba(16, 185, 129, 0.22)",
    pillBorder: "rgba(16, 185, 129, 0.55)",
    pillText: "#6ee7b7",
    cellBg: "rgba(16, 185, 129, 0.09)",
    cellBorder: "rgba(16, 185, 129, 0.30)",
    barColor: "#10b981",
    metGoal: true,
  };
}

function formatAxisHours(seconds: number): string {
  const hours = seconds / 3600;
  if (Number.isInteger(hours)) return `${hours}h`;
  return `${Number(hours.toFixed(1))}h`;
}

export function computeWeeklyChartScale(
  maxDaySeconds: number,
  dailyGoalSeconds: number
): {
  scaleMaxSeconds: number;
  goalLinePct: number | null;
  topLabel: string;
  midLabel: string;
} {
  const peak = Math.max(maxDaySeconds, 3600);
  const scaleMaxSeconds =
    peak <= 7200
      ? Math.ceil(peak / 1800) * 1800
      : Math.ceil(peak / 3600) * 3600;

  const goalLinePct =
    dailyGoalSeconds > 0 && dailyGoalSeconds <= scaleMaxSeconds
      ? (dailyGoalSeconds / scaleMaxSeconds) * 100
      : null;

  return {
    scaleMaxSeconds,
    goalLinePct,
    topLabel: formatAxisHours(scaleMaxSeconds),
    midLabel: formatAxisHours(scaleMaxSeconds / 2),
  };
}
