import { type PluginListenerHandle } from "@capacitor/core";
import { isAndroidNative, ScreenTime } from "@/lib/android-screen-time";

export const FLIP_TO_FOCUS_STORAGE_KEY = "studytracker_flip_to_focus_v1";

export function loadFlipToFocusEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(FLIP_TO_FOCUS_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveFlipToFocusEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FLIP_TO_FOCUS_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Starts listening for face-down / face-up phone orientation.
 * Uses native Android accelerometer + proximity sensors when available,
 * with a lightweight Web DeviceOrientation fallback on mobile browsers.
 */
export function startFlipToFocusWatcher(
  onChange: (faceDown: boolean) => void
): () => void {
  if (typeof window === "undefined") return () => {};

  if (isAndroidNative()) {
    let active = true;
    let handle: PluginListenerHandle | null = null;
    void ScreenTime.addListener("flipToFocusChanged", (event) => {
      if (!active) return;
      onChange(Boolean(event?.faceDown));
    })
      .then((h) => {
        if (!active) {
          void h.remove();
          return;
        }
        handle = h;
      })
      .catch(() => {});
    void ScreenTime.startFlipToFocus().catch(() => {});

    return () => {
      active = false;
      if (handle) {
        void handle.remove();
        handle = null;
      }
      void ScreenTime.stopFlipToFocus().catch(() => {});
    };
  }

  // Mobile browser fallback via DeviceOrientation
  let lastReported = false;
  let pendingState: boolean | null = null;
  let pendingTimer: number | null = null;

  const handleOrientation = (event: DeviceOrientationEvent) => {
    const beta = typeof event.beta === "number" ? event.beta : null;
    const gamma = typeof event.gamma === "number" ? event.gamma : null;
    if (beta === null || gamma === null) return;

    const isFaceDown = Math.abs(beta) > 150 || Math.abs(gamma) > 150;
    if (isFaceDown === lastReported) {
      if (pendingTimer !== null) {
        window.clearTimeout(pendingTimer);
        pendingTimer = null;
      }
      pendingState = null;
      return;
    }
    if (pendingState !== isFaceDown) {
      if (pendingTimer !== null) {
        window.clearTimeout(pendingTimer);
      }
      pendingState = isFaceDown;
      pendingTimer = window.setTimeout(() => {
        pendingTimer = null;
        lastReported = isFaceDown;
        onChange(isFaceDown);
      }, isFaceDown ? 2000 : 1200);
    }
  };

  window.addEventListener("deviceorientation", handleOrientation);
  return () => {
    if (pendingTimer !== null) {
      window.clearTimeout(pendingTimer);
    }
    window.removeEventListener("deviceorientation", handleOrientation);
  };
}
