import { saveActiveBreak } from "@/lib/break-tracker";
import { markSessionsCacheDirty } from "@/lib/local-study-cache";
import { supabase } from "@/lib/supabase";
import {
  buildLocalStudyTimerPayloadFromSynced,
  parseSyncedTimerState,
  shouldApplyRemoteTimerState,
  synthesizeSyncedTimerFromLegacyLiveStatus,
  type SyncedTimerState,
} from "@/lib/timer-sync-math";
import { STUDY_TIMER_UPDATED_EVENT } from "@/lib/ui-events";

export const CLOUD_TIMER_SYNCED_EVENT = "studytracker-cloud-timer-synced";

const DEVICE_ID_STORAGE_KEY = "studytracker_device_id_v1";
const LAST_SYNC_TS_PREFIX = "studytracker_timer_sync_ts_v1_";

let timerSyncSchemaMissing = false;

export type PushTimerStateInput = Omit<
  SyncedTimerState,
  "v" | "deviceId" | "updatedAtMs"
>;

export function getOrCreateTimerDeviceId(): string {
  if (typeof window === "undefined") return "server";
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.trim().length >= 4) {
      return existing.trim().slice(0, 80);
    }
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `dev_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`
        : `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `dev_ephemeral_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function readLastTimerSyncMs(userId: string): number {
  if (typeof window === "undefined" || !userId) return 0;
  try {
    const raw = window.localStorage.getItem(`${LAST_SYNC_TS_PREFIX}${userId}`);
    if (!raw) return 0;
    const ms = Number(raw);
    return Number.isFinite(ms) && ms > 0 ? Math.floor(ms) : 0;
  } catch {
    return 0;
  }
}

export function writeLastTimerSyncMs(userId: string, tsMs: number): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.setItem(
      `${LAST_SYNC_TS_PREFIX}${userId}`,
      String(Math.floor(tsMs))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function getNextTimerSyncTimestampMs(userId: string): number {
  return Math.max(Date.now(), readLastTimerSyncMs(userId) + 1);
}

function isMissingTimerColumnError(err: {
  code?: string;
  message?: string;
} | null): boolean {
  if (!err) return false;
  if (err.code === "42703") return true;
  const msg = (err.message || "").toLowerCase();
  return msg.includes("active_timer_state") || msg.includes("schema cache");
}

export async function pushCloudTimerState(
  userId: string,
  partialState: PushTimerStateInput
): Promise<{ ok: boolean; schemaMissing?: boolean; error?: string }> {
  if (typeof window === "undefined" || !userId) {
    return { ok: false, error: "Sign in required." };
  }

  const updatedAtMs = getNextTimerSyncTimestampMs(userId);
  writeLastTimerSyncMs(userId, updatedAtMs);

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { ok: false, error: "Offline" };
  }
  if (timerSyncSchemaMissing) {
    return { ok: false, schemaMissing: true };
  }

  const fullState: SyncedTimerState = {
    v: 1,
    deviceId: getOrCreateTimerDeviceId(),
    updatedAtMs,
    ...partialState,
  };

  try {
    const { error } = await supabase
      .from("profiles")
      .update({ active_timer_state: fullState })
      .eq("user_id", userId);

    if (error) {
      if (isMissingTimerColumnError(error)) {
        timerSyncSchemaMissing = true;
        return { ok: false, schemaMissing: true, error: error.message };
      }
      return { ok: false, error: error.message };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

export function applyRemoteTimerStateToLocalStorage(
  userId: string,
  remote: SyncedTimerState | null
): boolean {
  if (typeof window === "undefined" || !userId || !remote) return false;

  const localDeviceId = getOrCreateTimerDeviceId();
  const lastAppliedUpdatedAtMs = readLastTimerSyncMs(userId);
  const nowMs = Date.now();

  if (
    !shouldApplyRemoteTimerState({
      remote,
      localDeviceId,
      lastAppliedUpdatedAtMs,
      nowMs,
    })
  ) {
    return false;
  }

  writeLastTimerSyncMs(userId, remote.updatedAtMs);

  try {
    const localPayload = buildLocalStudyTimerPayloadFromSynced(remote, nowMs);
    if (localPayload) {
      window.localStorage.setItem("studyTimer", JSON.stringify(localPayload));
    } else {
      window.localStorage.removeItem("studyTimer");
    }
  } catch {
    // Ignore storage quota errors
  }

  saveActiveBreak(
    userId,
    remote.activeBreakStartedAtMs !== null
      ? {
          startedAtMs: remote.activeBreakStartedAtMs,
          autoResumeStudy: Boolean(remote.activeBreakAutoResume),
        }
      : null
  );

  if (remote.status === "idle" && remote.idleReason === "finished") {
    markSessionsCacheDirty(userId);
  }

  window.dispatchEvent(new CustomEvent(STUDY_TIMER_UPDATED_EVENT));
  window.dispatchEvent(
    new CustomEvent(CLOUD_TIMER_SYNCED_EVENT, {
      detail: { userId, state: remote },
    })
  );

  return true;
}

const inFlightPullByUser = new Map<
  string,
  Promise<{ applied: boolean; schemaMissing?: boolean }>
>();

export async function pullCloudTimerState(userId: string): Promise<{
  applied: boolean;
  schemaMissing?: boolean;
}> {
  if (typeof window === "undefined" || !userId) {
    return { applied: false };
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { applied: false };
  }

  const existing = inFlightPullByUser.get(userId);
  if (existing) {
    return existing;
  }

  const promise = (async (): Promise<{
    applied: boolean;
    schemaMissing?: boolean;
  }> => {
    try {
      if (!timerSyncSchemaMissing) {
        const fullRes = await supabase
          .from("profiles")
          .select("active_timer_state, studying_subject, studying_started_at")
          .eq("user_id", userId)
          .maybeSingle();

        if (!fullRes.error) {
          const parsed = parseSyncedTimerState(fullRes.data?.active_timer_state);
          if (parsed) {
            const applied = applyRemoteTimerStateToLocalStorage(userId, parsed);
            return { applied };
          }
          // Fallback if column exists but hasn't been written yet
          const hasLocalTimer = Boolean(
            window.localStorage.getItem("studyTimer")
          );
          if (!hasLocalTimer && fullRes.data) {
            const legacy = synthesizeSyncedTimerFromLegacyLiveStatus({
              studyingSubject: fullRes.data.studying_subject as string | null,
              studyingStartedAtIso: fullRes.data
                .studying_started_at as string | null,
              nowMs: Date.now(),
            });
            if (legacy) {
              return {
                applied: applyRemoteTimerStateToLocalStorage(userId, legacy),
              };
            }
          }
          return { applied: false };
        }

        if (isMissingTimerColumnError(fullRes.error)) {
          timerSyncSchemaMissing = true;
        } else {
          return { applied: false };
        }
      }

      // Pre-migration fallback: mirror live studying status if local timer is empty
      const hasLocalTimer = Boolean(window.localStorage.getItem("studyTimer"));
      if (hasLocalTimer) {
        return { applied: false, schemaMissing: true };
      }

      const legacyRes = await supabase
        .from("profiles")
        .select("studying_subject, studying_started_at")
        .eq("user_id", userId)
        .maybeSingle();

      if (legacyRes.error || !legacyRes.data) {
        return { applied: false, schemaMissing: true };
      }

      const legacy = synthesizeSyncedTimerFromLegacyLiveStatus({
        studyingSubject: legacyRes.data.studying_subject as string | null,
        studyingStartedAtIso: legacyRes.data.studying_started_at as string | null,
        nowMs: Date.now(),
      });
      if (!legacy) {
        return { applied: false, schemaMissing: true };
      }

      return {
        applied: applyRemoteTimerStateToLocalStorage(userId, legacy),
        schemaMissing: true,
      };
    } catch {
      return { applied: false };
    } finally {
      inFlightPullByUser.delete(userId);
    }
  })();

  inFlightPullByUser.set(userId, promise);
  return promise;
}
