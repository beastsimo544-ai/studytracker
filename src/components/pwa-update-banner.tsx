"use client";

import { Capacitor } from "@capacitor/core";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  fetchLatestAppVersion,
  isNewerAppVersion,
  type AppVersionManifest,
} from "@/lib/app-version";

const NATIVE_UPDATE_CHECK_COOLDOWN_MS = 30 * 60 * 1000;

export default function PwaUpdateBanner() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(
    null
  );
  const [nativeUpdate, setNativeUpdate] = useState<AppVersionManifest | null>(
    null
  );
  const [dismissed, setDismissed] = useState(false);
  const lastNativeCheckRef = useRef<number>(0);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (Capacitor.isNativePlatform()) {
      let active = true;

      const checkNativeUpdate = async () => {
        const now = Date.now();
        if (now - lastNativeCheckRef.current < NATIVE_UPDATE_CHECK_COOLDOWN_MS) {
          return;
        }
        lastNativeCheckRef.current = now;
        const remote = await fetchLatestAppVersion();
        if (!active || !remote || !isNewerAppVersion(remote)) return;

        try {
          if (
            window.sessionStorage.getItem(
              `studytracker_native_update_dismissed_${remote.buildCode}`
            ) === "1"
          ) {
            return;
          }
        } catch {
          // Ignore storage errors
        }

        setNativeUpdate(remote);
        setDismissed(false);
      };

      const handleVisibility = () => {
        if (document.visibilityState === "visible") {
          void checkNativeUpdate();
        }
      };

      void checkNativeUpdate();
      document.addEventListener("visibilitychange", handleVisibility);

      return () => {
        active = false;
        document.removeEventListener("visibilitychange", handleVisibility);
      };
    }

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

  if (dismissed) {
    return null;
  }

  if (nativeUpdate) {
    const handleDismissNative = () => {
      try {
        window.sessionStorage.setItem(
          `studytracker_native_update_dismissed_${nativeUpdate.buildCode}`,
          "1"
        );
      } catch {
        // Ignore storage errors
      }
      setDismissed(true);
    };

    return (
      <div className="no-print fixed bottom-20 right-4 z-50 flex items-center gap-2.5 rounded-2xl border border-emerald-400/35 bg-[#111114]/95 px-3.5 py-2.5 shadow-2xl backdrop-blur-md md:bottom-5">
        <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
        <span className="text-xs font-medium text-white">
          Update v{nativeUpdate.version} ready
        </span>
        <Link
          href="/download"
          className="inline-flex h-7 items-center rounded-lg bg-emerald-400 px-2.5 text-[11px] font-semibold text-black transition hover:bg-emerald-300"
        >
          Update
        </Link>
        <button
          type="button"
          aria-label="Dismiss update banner"
          onClick={handleDismissNative}
          className="px-1 text-sm leading-none text-white/45 transition hover:text-white"
        >
          ×
        </button>
      </div>
    );
  }

  if (!waitingWorker) {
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
