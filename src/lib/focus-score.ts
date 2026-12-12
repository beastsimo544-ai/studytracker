export function computeSessionFocusScore({
  durationSeconds,
  distractingSeconds = 0,
  distractionTracked = false,
}: {
  durationSeconds: number;
  distractingSeconds?: number;
  distractionTracked?: boolean;
}): { score: number; label: string } {
  const safeDuration = Math.max(0, durationSeconds);
  const mins = safeDuration / 60;
  // Base points from session endurance (up to 70 pts for 50m+)
  const endurancePoints = Math.min(70, Math.round((mins / 50) * 70));
  // Bonus points from focus purity (up to 30 pts)
  const purityRatio =
    distractionTracked && safeDuration > 0
      ? Math.max(0, 1 - distractingSeconds / safeDuration)
      : 1;
  const purityPoints = Math.round(purityRatio * 30);
  const score = Math.max(10, Math.min(100, endurancePoints + purityPoints));

  const label =
    score >= 90
      ? "Deep Flow"
      : score >= 75
        ? "Locked In"
        : score >= 55
          ? "Solid Focus"
          : "Warm-Up";

  return { score, label };
}
