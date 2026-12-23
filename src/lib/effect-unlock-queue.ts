export type UnlockedEffectKind = "profile" | "nameplate";

export type PendingEffectUnlockItem = {
  kind: UnlockedEffectKind;
  effectId: string;
  achievementId: string | null;
  unlockedByLabel: string;
  unlockedAtIso: string;
};

const MAX_PENDING_EFFECT_UNLOCKS = 12;

export function getPendingEffectUnlocksStorageKey(userId: string): string {
  return `studytracker_pending_effect_unlocks_v1_${userId}`;
}

export function isFocusTimerRunningFromRaw(
  rawStudyTimer: string | null | undefined
): boolean {
  if (!rawStudyTimer) return false;
  try {
    const parsed = JSON.parse(rawStudyTimer) as {
      timerMode?: unknown;
      pomodoroPhase?: unknown;
      startedAt?: unknown;
      isRunning?: unknown;
    } | null;
    if (!parsed || typeof parsed !== "object") return false;

    const running = parsed.startedAt != null || parsed.isRunning === true;
    if (!running) return false;

    // Allow showing unlock previews while on Pomodoro break.
    if (parsed.timerMode === "pomodoro" && parsed.pomodoroPhase === "break") {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export function parsePendingEffectUnlocks(
  raw: string | null | undefined
): PendingEffectUnlockItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const valid: PendingEffectUnlockItem[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Partial<PendingEffectUnlockItem>;
      if (item.kind !== "profile" && item.kind !== "nameplate") continue;
      if (typeof item.effectId !== "string" || !item.effectId.trim()) continue;
      if (
        typeof item.unlockedByLabel !== "string" ||
        !item.unlockedByLabel.trim()
      ) {
        continue;
      }
      if (typeof item.unlockedAtIso !== "string" || !item.unlockedAtIso.trim()) {
        continue;
      }
      valid.push({
        kind: item.kind,
        effectId: item.effectId.trim(),
        achievementId:
          typeof item.achievementId === "string" ? item.achievementId : null,
        unlockedByLabel: item.unlockedByLabel.trim(),
        unlockedAtIso: item.unlockedAtIso,
      });
    }
    return valid.slice(0, MAX_PENDING_EFFECT_UNLOCKS);
  } catch {
    return [];
  }
}

export function mergePendingEffectUnlocks(
  existing: PendingEffectUnlockItem[],
  incoming: PendingEffectUnlockItem[]
): PendingEffectUnlockItem[] {
  const byKey = new Map<string, PendingEffectUnlockItem>();
  for (const item of incoming) {
    byKey.set(`${item.kind}:${item.effectId}`, item);
  }
  for (const item of existing) {
    const key = `${item.kind}:${item.effectId}`;
    if (!byKey.has(key)) {
      byKey.set(key, item);
    }
  }
  return Array.from(byKey.values()).slice(0, MAX_PENDING_EFFECT_UNLOCKS);
}

export function canShowEffectUnlockModal(params: {
  pendingCount: number;
  isFocusTimerRunning: boolean;
  isDeferredByOtherModal: boolean;
  isBreakAlarmRinging: boolean;
}): boolean {
  return (
    params.pendingCount > 0 &&
    !params.isFocusTimerRunning &&
    !params.isDeferredByOtherModal &&
    !params.isBreakAlarmRinging
  );
}

export function getEffectsTabHref(kind: UnlockedEffectKind): string {
  return kind === "nameplate"
    ? "/profile?effects=nameplates"
    : "/profile?effects=profile";
}
