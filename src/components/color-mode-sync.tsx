"use client";

import { useEffect, useSyncExternalStore } from "react";
import { AMBIENT_BACKGROUND_UPDATED_EVENT } from "@/lib/ambient-background";
import { CLOUD_PREFS_HYDRATED_EVENT } from "@/lib/cloud-prefs-sync";
import {
  applyColorModeToDocument,
  COLOR_MODE_STORAGE_KEY,
  COLOR_MODE_UPDATED_EVENT,
  getResolvedColorMode,
  type ResolvedColorMode,
} from "@/lib/color-mode";
import { THEME_UPDATED_EVENT } from "@/lib/pro-theme";

let cachedResolvedMode: ResolvedColorMode | null = null;
const modeListeners = new Set<() => void>();
let modeSubscribed = false;

function readColorModeSnapshot(): ResolvedColorMode {
  if (typeof window === "undefined") return "dark";
  if (cachedResolvedMode === null) {
    cachedResolvedMode = getResolvedColorMode();
  }
  return cachedResolvedMode;
}

function handleModeRefresh() {
  const next = applyColorModeToDocument();
  if (cachedResolvedMode !== next) {
    cachedResolvedMode = next;
    modeListeners.forEach((listener) => listener());
  }
}

function handleModeStorage(event: StorageEvent) {
  if (
    !event.key ||
    event.key === COLOR_MODE_STORAGE_KEY ||
    event.key === "studytracker_oled_mode_v1"
  ) {
    handleModeRefresh();
  }
}

function subscribeColorMode(onStoreChange: () => void) {
  if (typeof window === "undefined") {
    return () => {};
  }

  modeListeners.add(onStoreChange);

  if (!modeSubscribed) {
    modeSubscribed = true;
    cachedResolvedMode = getResolvedColorMode();
    window.addEventListener(COLOR_MODE_UPDATED_EVENT, handleModeRefresh);
    window.addEventListener(CLOUD_PREFS_HYDRATED_EVENT, handleModeRefresh);
    window.addEventListener(THEME_UPDATED_EVENT, handleModeRefresh);
    window.addEventListener(
      AMBIENT_BACKGROUND_UPDATED_EVENT,
      handleModeRefresh
    );
    window.addEventListener("storage", handleModeStorage);

    if (typeof window.matchMedia === "function") {
      const media = window.matchMedia("(prefers-color-scheme: dark)");
      if (typeof media.addEventListener === "function") {
        media.addEventListener("change", handleModeRefresh);
      } else if (typeof media.addListener === "function") {
        media.addListener(handleModeRefresh);
      }
    }
  }

  return () => {
    modeListeners.delete(onStoreChange);
  };
}

export function useResolvedColorMode(): ResolvedColorMode {
  return useSyncExternalStore(
    subscribeColorMode,
    readColorModeSnapshot,
    () => "dark" as ResolvedColorMode
  );
}

export default function ColorModeSync() {
  useEffect(() => {
    const sync = () => {
      handleModeRefresh();
    };
    sync();

    let media: MediaQueryList | null = null;
    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function"
    ) {
      media = window.matchMedia("(prefers-color-scheme: dark)");
      if (typeof media.addEventListener === "function") {
        media.addEventListener("change", sync);
      } else if (typeof media.addListener === "function") {
        media.addListener(sync);
      }
    }

    window.addEventListener(COLOR_MODE_UPDATED_EVENT, sync);
    window.addEventListener(CLOUD_PREFS_HYDRATED_EVENT, sync);
    window.addEventListener(THEME_UPDATED_EVENT, sync);
    window.addEventListener("studytracker:ambient-bg-updated", sync);
    window.addEventListener("storage", handleModeStorage);

    return () => {
      if (media) {
        if (typeof media.removeEventListener === "function") {
          media.removeEventListener("change", sync);
        } else if (typeof media.removeListener === "function") {
          media.removeListener(sync);
        }
      }
      window.removeEventListener(COLOR_MODE_UPDATED_EVENT, sync);
      window.removeEventListener(CLOUD_PREFS_HYDRATED_EVENT, sync);
      window.removeEventListener(THEME_UPDATED_EVENT, sync);
      window.removeEventListener("studytracker:ambient-bg-updated", sync);
      window.removeEventListener("storage", handleModeStorage);
    };
  }, []);

  return null;
}
