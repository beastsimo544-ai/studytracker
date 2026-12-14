export function sanitizeNextPath(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return null;
  }
  const pathOnly = trimmed.split(/[?#]/)[0]?.toLowerCase() || "/";
  if (pathOnly === "/login" || pathOnly === "/register") {
    return null;
  }
  return trimmed;
}

export function resolvePostLoginPath(
  nextParam: string | null,
  rawStudyTimer: string | null
): string {
  const safeNext = sanitizeNextPath(nextParam);
  if (safeNext) {
    return safeNext;
  }
  if (rawStudyTimer) {
    try {
      const parsed = JSON.parse(rawStudyTimer) as { isRunning?: unknown } | null;
      if (parsed && Boolean(parsed.isRunning)) {
        return "/timer";
      }
    } catch {
      // Ignore malformed stored timer JSON
    }
  }
  return "/dashboard";
}
