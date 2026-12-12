import { supabase } from "@/lib/supabase";

export type FunnelEventName =
  | "onboarding_completed"
  | "session_saved"
  | "pricing_viewed"
  | "public_profile_enabled"
  | "soundscape_started"
  | "schedule_autofilled";

const FUNNEL_COUNTS_KEY = "studytracker_funnel_counts_v1";

export function loadLocalFunnelCounts(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(FUNNEL_COUNTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as Record<string, number>;
  } catch {
    return {};
  }
}

export function trackFunnelEvent(
  userId: string | null,
  eventName: FunnelEventName,
  meta: Record<string, string | number | boolean> = {}
): void {
  if (typeof window === "undefined") return;

  try {
    const counts = loadLocalFunnelCounts();
    counts[eventName] = (counts[eventName] || 0) + 1;
    window.localStorage.setItem(FUNNEL_COUNTS_KEY, JSON.stringify(counts));
  } catch {
    // Ignore storage errors
  }

  if (!userId) return;

  void (async () => {
    try {
      await supabase.from("funnel_events").insert({
        user_id: userId,
        event_name: eventName,
        meta,
      });
    } catch {
      // Ignore optional analytics errors
    }
  })();
}
