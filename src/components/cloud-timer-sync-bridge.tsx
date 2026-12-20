"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  cancelPomodoroFinishNotification,
  clearOngoingTimerNotification,
} from "@/lib/notifications";
import { getFastSessionUser, supabase } from "@/lib/supabase";
import {
  applyRemoteTimerStateToLocalStorage,
  CLOUD_TIMER_SYNCED_EVENT,
  pullCloudTimerState,
} from "@/lib/timer-sync";
import {
  parseSyncedTimerState,
  type SyncedTimerState,
} from "@/lib/timer-sync-math";

export default function CloudTimerSyncBridge() {
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    let active = true;

    void getFastSessionUser().then((user) => {
      if (active) setUserId(user?.id ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setUserId(session?.user?.id ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!userId) return;

    void pullCloudTimerState(userId);

    const handleRemoteSynced = (event: Event) => {
      const custom = event as CustomEvent<{
        userId?: string;
        state?: SyncedTimerState;
      }>;
      const state = custom.detail?.state;
      if (!state || custom.detail?.userId !== userId) return;

      const cleanPath = (pathnameRef.current || "").replace(/\/+$/, "");
      if (cleanPath !== "/timer" && state.status === "idle") {
        void clearOngoingTimerNotification();
        void cancelPomodoroFinishNotification();
      }
    };

    window.addEventListener(CLOUD_TIMER_SYNCED_EVENT, handleRemoteSynced);

    const channel = supabase
      .channel(`cloud-timer-sync-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "profiles",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const row = payload.new as { active_timer_state?: unknown } | null;
          if (!row || !("active_timer_state" in row)) return;
          const parsed = parseSyncedTimerState(row.active_timer_state);
          if (parsed) {
            applyRemoteTimerStateToLocalStorage(userId, parsed);
          }
        }
      )
      .subscribe();

    const handleWakeOrFocus = () => {
      if (document.visibilityState === "visible") {
        void pullCloudTimerState(userId);
      }
    };
    const handleOnline = () => {
      void pullCloudTimerState(userId);
    };

    const pollInterval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void pullCloudTimerState(userId);
      }
    }, 30_000);

    document.addEventListener("visibilitychange", handleWakeOrFocus);
    window.addEventListener("focus", handleWakeOrFocus);
    window.addEventListener("online", handleOnline);

    return () => {
      window.clearInterval(pollInterval);
      window.removeEventListener(CLOUD_TIMER_SYNCED_EVENT, handleRemoteSynced);
      document.removeEventListener("visibilitychange", handleWakeOrFocus);
      window.removeEventListener("focus", handleWakeOrFocus);
      window.removeEventListener("online", handleOnline);
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  return null;
}
