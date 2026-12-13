import { Capacitor } from "@capacitor/core";
import { normalizeCountryCode } from "@/lib/country-format";
import { loadPrivacyPrefs } from "@/lib/privacy-prefs";
import { SITE_URL } from "@/lib/site-config";
import { supabase } from "@/lib/supabase";

export {
  countryCodeToFlag,
  formatCountryBadge,
  getCountryName,
  normalizeCountryCode,
} from "@/lib/country-format";

export const PROFILE_COUNTRY_UPDATED_EVENT =
  "studytracker-profile-country-updated";

const SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
let countrySchemaMissing = false;

type CachedCountry = { code: string | null; checkedAt: number };

function cacheKey(userId: string): string {
  return `studytracker_country_synced_v2_${userId}`;
}

function readCache(userId: string): CachedCountry | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(cacheKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedCountry>;
    return {
      code: normalizeCountryCode(parsed.code ?? null),
      checkedAt: typeof parsed.checkedAt === "number" ? parsed.checkedAt : 0,
    };
  } catch {
    return null;
  }
}

function writeCache(userId: string, value: CachedCountry) {
  try {
    window.localStorage.setItem(cacheKey(userId), JSON.stringify(value));
  } catch {
    // Ignore storage errors
  }
}

function dispatchUpdate(userId: string, countryCode: string | null) {
  window.dispatchEvent(
    new CustomEvent(PROFILE_COUNTRY_UPDATED_EVENT, {
      detail: { userId, countryCode },
    })
  );
}

function isMissingColumn(err: { message?: string; code?: string } | null) {
  if (!err) return false;
  return err.code === "42703" || (err.message || "").includes("country_code");
}

export function loadCachedCountryCode(userId: string | null): string | null {
  if (!userId) return null;
  return readCache(userId)?.code ?? null;
}

export async function clearUserCountry(userId: string): Promise<void> {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.removeItem(cacheKey(userId));
  } catch {
    // Ignore
  }
  dispatchUpdate(userId, null);
  if (countrySchemaMissing) return;
  const { error } = await supabase
    .from("profiles")
    .update({ country_code: null })
    .eq("user_id", userId);
  if (isMissingColumn(error)) countrySchemaMissing = true;
}

export async function syncUserCountryFromIp(
  userId: string,
  options?: { force?: boolean }
): Promise<string | null> {
  if (typeof window === "undefined" || !userId || countrySchemaMissing) {
    return null;
  }
  if (!loadPrivacyPrefs(userId).showCountryOnProfile) return null;

  const cached = readCache(userId);
  if (
    !options?.force &&
    cached &&
    Date.now() - cached.checkedAt < SYNC_INTERVAL_MS
  ) {
    return cached.code;
  }

  let detected: string | null = null;
  try {
    const base = Capacitor.isNativePlatform() ? SITE_URL : "";
    const res = await fetch(`${base}/api/geo`, { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { countryCode?: string | null };
      detected = normalizeCountryCode(json.countryCode ?? null);
    }
  } catch {
    detected = null;
  }

  if (!detected) {
    return cached?.code ?? null;
  }

  let dbSaved = true;
  if (options?.force || detected !== cached?.code) {
    const { error } = await supabase
      .from("profiles")
      .update({ country_code: detected })
      .eq("user_id", userId);
    if (error) {
      dbSaved = false;
      if (isMissingColumn(error)) {
        countrySchemaMissing = true;
      }
    }
  }

  if (dbSaved) {
    writeCache(userId, { code: detected, checkedAt: Date.now() });
  }
  dispatchUpdate(userId, detected);
  return detected;
}
