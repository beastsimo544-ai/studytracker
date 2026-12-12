export const LOCAL_PREF_CHANGED_EVENT = "studytracker-local-pref-changed";

export function notifyLocalPrefChanged(userId?: string | null): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(LOCAL_PREF_CHANGED_EVENT, {
      detail: { userId: userId ?? null },
    })
  );
}
