export const ANDROID_BETA_MODAL_STORAGE_KEY =
  "studytracker_beta_modal_status";
export const APP_NAV_GLOW_CLICKED_KEY = "studytracker_app_nav_clicked_v1";
export const ANDROID_BETA_CLICKED_STEPS_KEY =
  "studytracker_beta_clicked_steps_v1";

export type AndroidBetaModalStatus = "not_android" | "dismissed" | "completed";

export type AndroidBetaStep = {
  stepNumber: 1 | 2 | 3;
  title: string;
  hint: string;
  label: string;
  url: string;
};

export const ANDROID_BETA_STEPS: readonly AndroidBetaStep[] = [
  {
    stepNumber: 1,
    title: "Join the Tester Group",
    hint: 'Click "Join group" on the page that opens.',
    label: "1. Join Google Group",
    url: "https://groups.google.com/g/studyingtracker",
  },
  {
    stepNumber: 2,
    title: "Become a Tester",
    hint: 'Click "Become a tester" to accept the invite.',
    label: "2. Opt In on Web",
    url: "https://play.google.com/apps/testing/com.studytracker.mohamed.app",
  },
  {
    stepNumber: 3,
    title: "Install on Your Phone",
    hint: 'Click "Install" to send it straight to your Android phone—keep it for 14 days.',
    label: "3. Open Play Store",
    url: "https://play.google.com/store/apps/details?id=com.studytracker.mohamed.app",
  },
] as const;

export function isTerminalBetaModalStatus(
  raw: string | null | undefined
): raw is AndroidBetaModalStatus {
  return raw === "not_android" || raw === "dismissed" || raw === "completed";
}

export function shouldAutoOpenBetaModal(
  storedStatus: string | null | undefined,
  isNativeApp: boolean
): boolean {
  if (isNativeApp) return false;
  return !isTerminalBetaModalStatus(storedStatus);
}

export function isBetaStepUnlocked(
  stepNumber: 1 | 2 | 3,
  completedSteps: ReadonlySet<number>
): boolean {
  if (stepNumber === 1) return true;
  if (stepNumber === 2) return completedSteps.has(1);
  return completedSteps.has(1) && completedSteps.has(2);
}

export function shouldGlowAppNav(
  clickedRaw: string | null | undefined,
  isNativeApp: boolean
): boolean {
  if (isNativeApp) return false;
  return clickedRaw !== "1";
}

export function parseClickedBetaSteps(
  raw: string | null | undefined
): Array<1 | 2 | 3> {
  if (!raw || typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<1 | 2 | 3>();
    for (const item of parsed) {
      if (item === 1 || item === 2 || item === 3) {
        seen.add(item);
      }
    }
    return Array.from(seen).sort((a, b) => a - b);
  } catch {
    return [];
  }
}
