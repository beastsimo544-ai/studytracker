"use client";

import { useSyncExternalStore } from "react";
import { loadEffectsDisabled } from "@/lib/profile-effects";

let cachedValue: boolean | null = null;
const listeners = new Set<() => void>();
let attached = false;

function readCached(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  if (cachedValue === null) {
    cachedValue = loadEffectsDisabled();
  }
  return cachedValue;
}

function handleUpdate() {
  const next = loadEffectsDisabled();
  if (cachedValue !== next) {
    cachedValue = next;
    listeners.forEach((listener) => listener());
  }
}

function handleStorage(event: StorageEvent) {
  if (!event.key || event.key === "studytracker_effects_disabled") {
    handleUpdate();
  }
}

function subscribe(onStoreChange: () => void) {
  if (typeof window === "undefined") {
    return () => {};
  }

  listeners.add(onStoreChange);

  if (!attached) {
    attached = true;
    cachedValue = loadEffectsDisabled();
    window.addEventListener("profile-effects-disabled-updated", handleUpdate);
    window.addEventListener("storage", handleStorage);
  }

  return () => {
    listeners.delete(onStoreChange);
    if (listeners.size === 0 && attached) {
      attached = false;
      window.removeEventListener(
        "profile-effects-disabled-updated",
        handleUpdate
      );
      window.removeEventListener("storage", handleStorage);
    }
  };
}

export function useEffectsDisabled(): boolean {
  return useSyncExternalStore(subscribe, readCached, () => false);
}
