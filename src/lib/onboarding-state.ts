const ONBOARDING_KEY_PREFIX = "studytracker_onboarding_done_v1_";
export const ONBOARDING_STATE_CHANGED_EVENT = "studytracker:onboarding-state-changed";
export const FREE_TRIAL_MODAL_DISMISS_PREFIX = "studytracker_free_trial_modal_dismissed_v1_";

export function markOnboardingCompleted(userId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${ONBOARDING_KEY_PREFIX}${userId}`, "1");
  } catch {
    // Ignore storage errors
  }
}

export function isOnboardingCompleted(userId: string): boolean {
  if (typeof window === "undefined") return true;
  try {
    return (
      window.localStorage.getItem(`${ONBOARDING_KEY_PREFIX}${userId}`) === "1"
    );
  } catch {
    return false;
  }
}

export function clearOnboardingCompleted(userId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(`${ONBOARDING_KEY_PREFIX}${userId}`);
  } catch {
    // Ignore storage errors
  }
}

export function setOnboardingModalOpen(isOpen: boolean): void {
  if (typeof document === "undefined") return;
  if (isOpen) {
    document.body.dataset.onboardingOpen = "1";
  } else {
    delete document.body.dataset.onboardingOpen;
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(ONBOARDING_STATE_CHANGED_EVENT));
  }
}

export function isOnboardingModalOpen(): boolean {
  return typeof document !== "undefined" && document.body.dataset.onboardingOpen === "1";
}

export function recordFreeTrialModalDismissed(userId: string | null): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.setItem(
      `${FREE_TRIAL_MODAL_DISMISS_PREFIX}${userId}`,
      String(Date.now())
    );
  } catch {
    // Ignore storage quota errors
  }
}
