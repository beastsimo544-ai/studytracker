const ONBOARDING_KEY_PREFIX = "studytracker_onboarding_done_v1_";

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
