import { notifyLocalPrefChanged } from "@/lib/pref-sync-signal";
import { loadOledMode, saveAndApplyOledMode } from "@/lib/pro-theme";
import {
  AMBIENT_BACKGROUNDS,
  type ActiveAmbientBackgroundId,
  type AmbientBackgroundId,
  type AmbientBackgroundPreset,
  DEFAULT_AMBIENT_BACKGROUND,
  isActiveAmbientBackgroundId,
  isValidAmbientBackgroundId,
  resolveAmbientBackgroundId,
} from "@/lib/ambient-background-math";

export {
  AMBIENT_BACKGROUNDS,
  DEFAULT_AMBIENT_BACKGROUND,
  isActiveAmbientBackgroundId,
  isValidAmbientBackgroundId,
  resolveAmbientBackgroundId,
  type ActiveAmbientBackgroundId,
  type AmbientBackgroundId,
  type AmbientBackgroundPreset,
};

export const AMBIENT_BACKGROUND_STORAGE_KEY = "studytracker_ambient_bg_v1";
export const AMBIENT_BACKGROUND_LAST_ACTIVE_KEY =
  "studytracker_ambient_bg_last_v1";
export const AMBIENT_BACKGROUND_UPDATED_EVENT =
  "studytracker:ambient-bg-updated";

export function loadAmbientBackground(): AmbientBackgroundId {
  if (typeof window === "undefined") return "off";
  try {
    const raw = window.localStorage.getItem(AMBIENT_BACKGROUND_STORAGE_KEY);
    return resolveAmbientBackgroundId(raw, loadOledMode());
  } catch {
    return loadOledMode() ? "off" : DEFAULT_AMBIENT_BACKGROUND;
  }
}

export function loadLastActiveAmbientBackground(): ActiveAmbientBackgroundId {
  if (typeof window === "undefined") return DEFAULT_AMBIENT_BACKGROUND;
  try {
    const raw = window.localStorage.getItem(AMBIENT_BACKGROUND_LAST_ACTIVE_KEY);
    if (isActiveAmbientBackgroundId(raw)) return raw;
    const current = window.localStorage.getItem(AMBIENT_BACKGROUND_STORAGE_KEY);
    if (isActiveAmbientBackgroundId(current)) return current;
    return DEFAULT_AMBIENT_BACKGROUND;
  } catch {
    return DEFAULT_AMBIENT_BACKGROUND;
  }
}

export function applyAmbientBackgroundToDocument(id: AmbientBackgroundId): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.ambientBg = id;
}

export function saveAndApplyAmbientBackground(id: AmbientBackgroundId): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(AMBIENT_BACKGROUND_STORAGE_KEY, id);
    if (id !== "off") {
      window.localStorage.setItem(AMBIENT_BACKGROUND_LAST_ACTIVE_KEY, id);
    }
  } catch {
    // Ignore storage quota errors
  }

  if (id !== "off" && loadOledMode()) {
    saveAndApplyOledMode(false);
  }

  applyAmbientBackgroundToDocument(id);
  window.dispatchEvent(
    new CustomEvent(AMBIENT_BACKGROUND_UPDATED_EVENT, { detail: { id } })
  );
  notifyLocalPrefChanged();
}

export function toggleAmbientBackground(): AmbientBackgroundId {
  const current = loadAmbientBackground();
  const next: AmbientBackgroundId =
    current === "off" ? loadLastActiveAmbientBackground() : "off";
  saveAndApplyAmbientBackground(next);
  return next;
}
