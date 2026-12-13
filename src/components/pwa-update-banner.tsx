"use client";

import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";

export default function PwaUpdateBanner() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(
    null
  );
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (Capacitor.isNativePlatform()) return;
    if (!("serviceWorker" in navigator)) return;

    let isMounted = true;
    let refreshing = false;

    const handleControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener(
      "controllerchange",
      handleControllerChange
    );

    const watchRegistration = async () => {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (!reg || !isMounted) return;

        if (reg.waiting && navigator.serviceWorker.controller) {
          setWaitingWorker(reg.waiting);
        }

        reg.addEventListener("updatefound", () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (
              installing.state === "installed" &&
              navigator.serviceWorker.controller &&
              isMounted
            ) {
              setWaitingWorker(installing);
              setDismissed(false);
            }
          });
        });
      } catch {
        // Ignore ServiceWorker lookup errors
      }
    };

    void watchRegistration();

    return () => {
      isMounted = false;
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        handleControllerChange
      );
    };
  }, []);

  if (!waitingWorker || dismissed) {
    return null;
  }

  const handleApplyUpdate = () => {
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
  };

  return (
    <div className="no-print fixed bottom-20 right-4 z-50 flex items-center gap-2.5 rounded-2xl border border-emerald-400/35 bg-[#111114]/95 px-3.5 py-2.5 shadow-2xl backdrop-blur-md md:bottom-5">
      <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
      <span className="text-xs font-medium text-white">
        New update ready
      </span>
      <button
        type="button"
        onClick={handleApplyUpdate}
        className="h-7 rounded-lg bg-emerald-400 px-2.5 text-[11px] font-semibold text-black transition hover:bg-emerald-300"
      >
        Refresh
      </button>
      <button
        type="button"
        aria-label="Dismiss update banner"
        onClick={() => setDismissed(true)}
        className="px-1 text-sm leading-none text-white/45 transition hover:text-white"
      >
        ×
      </button>
    </div>
  );
}
