import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { isAndroidNative } from "@/lib/android-screen-time";
import {
  formatNowPlayingDisplay,
  getNowPlayingSourceMeta,
  isNowPlayingFresh,
  NOW_PLAYING_STALE_MS,
  normalizeNowPlayingSource,
  parseNowPlaying,
  resolveVisibleNowPlaying,
  type NowPlayingData,
  type NowPlayingSource,
} from "@/lib/now-playing-math";
import { supabase } from "@/lib/supabase";

export {
  formatNowPlayingDisplay,
  getNowPlayingSourceMeta,
  isNowPlayingFresh,
  NOW_PLAYING_STALE_MS,
  normalizeNowPlayingSource,
  parseNowPlaying,
  resolveVisibleNowPlaying,
  type NowPlayingData,
  type NowPlayingSource,
};

export const NOW_PLAYING_UPDATED_EVENT = "studytracker:now-playing-updated";

const SHARE_LISTENING_PREFIX = "studytracker_share_listening_v1_";

type NativeNowPlayingResult = {
  playing?: boolean;
  title?: string;
  artist?: string;
  source?: string;
  updated_at?: string;
};

type NowPlayingPluginInterface = {
  checkPermission(): Promise<{ granted: boolean }>;
  openPermissionSettings(): Promise<void>;
  getCurrentTrack(): Promise<NativeNowPlayingResult>;
  addListener(
    eventName: "nowPlayingChanged",
    listenerFunc: (data: NativeNowPlayingResult) => void
  ): Promise<PluginListenerHandle>;
};

const NowPlaying = registerPlugin<NowPlayingPluginInterface>("NowPlaying");

export function loadLocalShareListening(userId: string): boolean {
  if (typeof window === "undefined" || !userId) return true;
  try {
    const raw = window.localStorage.getItem(`${SHARE_LISTENING_PREFIX}${userId}`);
    if (raw === "0" || raw === "false") return false;
    return true;
  } catch {
    return true;
  }
}

export function saveLocalShareListening(userId: string, enabled: boolean): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.setItem(
      `${SHARE_LISTENING_PREFIX}${userId}`,
      enabled ? "1" : "0"
    );
  } catch {
    // Ignore storage quota errors
  }
}

function isMissingColumnError(message?: string, code?: string): boolean {
  const lower = (message || "").toLowerCase();
  return (
    code === "42703" ||
    lower.includes("now_playing") ||
    lower.includes("share_listening") ||
    lower.includes("does not exist") ||
    lower.includes("schema cache")
  );
}

export async function syncNowPlayingToSupabase(
  userId: string,
  track: NowPlayingData | null
): Promise<boolean> {
  if (!userId) return false;
  if (track && !loadLocalShareListening(userId)) {
    track = null;
  }

  const payload = track
    ? {
        title: track.title.trim().slice(0, 160),
        artist: track.artist.trim().slice(0, 160),
        source: track.source,
        updated_at: track.updated_at || new Date().toISOString(),
      }
    : null;

  const { error } = await supabase
    .from("profiles")
    .update({ now_playing: payload })
    .eq("user_id", userId);

  if (error) {
    if (!isMissingColumnError(error.message, error.code)) {
      console.warn("NowPlaying sync error:", error.message);
    }
    return false;
  }

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(NOW_PLAYING_UPDATED_EVENT, {
        detail: { userId, nowPlaying: payload },
      })
    );
  }
  return true;
}

export async function saveShareListeningSetting(
  userId: string,
  enabled: boolean
): Promise<{ ok: boolean; error?: string }> {
  if (!userId) return { ok: false, error: "Sign in required." };
  saveLocalShareListening(userId, enabled);

  const patch: Record<string, unknown> = { share_listening: enabled };
  if (!enabled) {
    patch.now_playing = null;
  }

  const { error } = await supabase
    .from("profiles")
    .update(patch)
    .eq("user_id", userId);

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(NOW_PLAYING_UPDATED_EVENT, {
        detail: { userId, shareListening: enabled, ...(enabled ? {} : { nowPlaying: null }) },
      })
    );
  }

  if (error) {
    if (isMissingColumnError(error.message, error.code)) {
      return {
        ok: false,
        error: "Run the latest SQL migration in Supabase SQL Editor to enable listening status sharing.",
      };
    }
    return { ok: false, error: error.message };
  }

  return { ok: true };
}

export function mapNativeTrackResult(
  res: NativeNowPlayingResult | null | undefined
): NowPlayingData | null {
  if (!res || !res.playing) return null;
  return parseNowPlaying({
    title: res.title ?? "",
    artist: res.artist ?? "",
    source: res.source ?? "",
    updated_at: res.updated_at || new Date().toISOString(),
  });
}

export async function checkAndroidNotificationListenerPermission(): Promise<boolean> {
  if (!isAndroidNative()) return false;
  try {
    const res = await NowPlaying.checkPermission();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function openAndroidNotificationListenerSettings(): Promise<void> {
  if (!isAndroidNative()) return;
  try {
    await NowPlaying.openPermissionSettings();
  } catch {
    // Ignore native intent errors
  }
}

export async function getAndroidNowPlaying(): Promise<NowPlayingData | null> {
  if (!isAndroidNative()) return null;
  try {
    const res = await NowPlaying.getCurrentTrack();
    return mapNativeTrackResult(res);
  } catch {
    return null;
  }
}

export function addAndroidNowPlayingListener(
  onTrackChange: (track: NowPlayingData | null) => void
): () => void {
  if (!isAndroidNative() || !Capacitor.isNativePlatform()) {
    return () => {};
  }

  let removed = false;
  let handle: PluginListenerHandle | null = null;

  void NowPlaying.addListener("nowPlayingChanged", (payload) => {
    if (removed) return;
    onTrackChange(mapNativeTrackResult(payload));
  })
    .then((listenerHandle) => {
      if (removed) {
        void listenerHandle.remove();
      } else {
        handle = listenerHandle;
      }
    })
    .catch(() => {
      // Ignore listener attach failures
    });

  return () => {
    removed = true;
    if (handle) {
      void handle.remove();
      handle = null;
    }
  };
}
