import { Capacitor } from "@capacitor/core";
import bundledVersion from "../../public/app-version.json";
import { SITE_URL } from "@/lib/site-config";

export interface AppVersionManifest {
  version: string;
  buildCode: number;
  apkUrl: string;
  downloadPageUrl: string;
  notes?: string;
  releasedAt?: string;
}

export const PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=com.studytracker.mohamed.app";

export const IS_PLAY_STORE_BUILD =
  process.env.NEXT_PUBLIC_PLAY_STORE_BUILD === "true";

export const CURRENT_APP_VERSION: string =
  typeof bundledVersion.version === "string" && bundledVersion.version.trim()
    ? bundledVersion.version.trim()
    : "1.1.0";

export const CURRENT_APP_BUILD_CODE: number =
  typeof bundledVersion.buildCode === "number" &&
  Number.isFinite(bundledVersion.buildCode)
    ? bundledVersion.buildCode
    : 2;

const UPDATE_REMINDER_STORAGE_KEY = "studytracker_update_reminded_v1";
const REMINDER_REPEAT_INTERVAL_MS = 24 * 60 * 60 * 1000;

export function isNewerAppVersion(remote: AppVersionManifest): boolean {
  return (
    typeof remote.buildCode === "number" &&
    Number.isFinite(remote.buildCode) &&
    remote.buildCode > CURRENT_APP_BUILD_CODE
  );
}

export async function fetchLatestAppVersion(): Promise<AppVersionManifest | null> {
  if (typeof window === "undefined") return null;

  const cacheBuster = Date.now();
  const url = Capacitor.isNativePlatform()
    ? `${SITE_URL}/app-version.json?t=${cacheBuster}`
    : `/app-version.json?t=${cacheBuster}`;

  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;

    const raw = (await res.json()) as Partial<AppVersionManifest> | null;
    if (
      !raw ||
      typeof raw.version !== "string" ||
      !raw.version.trim() ||
      typeof raw.buildCode !== "number" ||
      !Number.isFinite(raw.buildCode)
    ) {
      return null;
    }

    return {
      version: raw.version.trim(),
      buildCode: Math.floor(raw.buildCode),
      apkUrl:
        typeof raw.apkUrl === "string" && raw.apkUrl.trim()
          ? raw.apkUrl.trim()
          : `${SITE_URL}/StudyTracker.apk`,
      downloadPageUrl:
        typeof raw.downloadPageUrl === "string" && raw.downloadPageUrl.trim()
          ? raw.downloadPageUrl.trim()
          : `${SITE_URL}/download`,
      notes: typeof raw.notes === "string" ? raw.notes.trim() : undefined,
      releasedAt:
        typeof raw.releasedAt === "string" ? raw.releasedAt.trim() : undefined,
    };
  } catch {
    return null;
  }
}

export function shouldRemindForUpdate(buildCode: number): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem(UPDATE_REMINDER_STORAGE_KEY);
    if (!raw) return true;

    const parsed = JSON.parse(raw) as {
      buildCode?: unknown;
      remindedAtMs?: unknown;
    };

    if (
      typeof parsed.buildCode !== "number" ||
      typeof parsed.remindedAtMs !== "number"
    ) {
      return true;
    }

    if (parsed.buildCode < buildCode) {
      return true;
    }

    return Date.now() - parsed.remindedAtMs >= REMINDER_REPEAT_INTERVAL_MS;
  } catch {
    return true;
  }
}

export function markUpdateReminded(buildCode: number): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      UPDATE_REMINDER_STORAGE_KEY,
      JSON.stringify({
        buildCode,
        remindedAtMs: Date.now(),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}
