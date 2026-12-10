"use client";

import { memo, useSyncExternalStore } from "react";

let currentNowMs = Date.now();
const subscribers = new Set<() => void>();
let intervalId: number | null = null;

function subscribe(onStoreChange: () => void) {
  if (typeof window === "undefined") {
    return () => {};
  }

  subscribers.add(onStoreChange);

  if (intervalId === null) {
    currentNowMs = Date.now();
    intervalId = window.setInterval(() => {
      currentNowMs = Date.now();
      subscribers.forEach((cb) => cb());
    }, 1000);
  }

  return () => {
    subscribers.delete(onStoreChange);
    if (subscribers.size === 0 && intervalId !== null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
  };
}

function getSnapshot(): number {
  return currentNowMs;
}

export const LiveElapsedText = memo(function LiveElapsedText({
  startedAtIso,
}: {
  startedAtIso: string;
}) {
  const nowMs = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const startMs = new Date(startedAtIso).getTime();
  if (Number.isNaN(startMs)) return null;

  const elapsedSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const hours = Math.floor(elapsedSec / 3600);
  const minutes = Math.floor((elapsedSec % 3600) / 60);
  const secs = elapsedSec % 60;
  const label =
    hours > 0
      ? `${hours}h ${String(minutes).padStart(2, "0")}m`
      : `${minutes}m ${String(secs).padStart(2, "0")}s`;

  return <>{label}</>;
});
