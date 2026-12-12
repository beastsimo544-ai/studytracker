export const OPEN_SHORTCUTS_MODAL_EVENT = "studytracker-open-shortcuts";
export const STUDY_TIMER_UPDATED_EVENT = "study-timer-updated";

export function openShortcutsModal(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_SHORTCUTS_MODAL_EVENT));
}
