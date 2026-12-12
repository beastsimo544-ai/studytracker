export type AppGuideStep = {
  id: "daily-goal" | "distraction-shield" | "timer-controls" | "friends-social";
  route: "/dashboard" | "/timer" | "/friends";
  selector: string;
  badge: string;
  title: string;
  body: string;
};

export const START_APP_GUIDE_TOUR_EVENT = "studytracker-start-app-guide-tour";
const GUIDE_TOUR_STEP_KEY = "studytracker_guide_tour_step_v1";

export const APP_GUIDE_STEPS: AppGuideStep[] = [
  {
    id: "daily-goal",
    route: "/dashboard",
    selector: '[data-tour="daily-goal"]',
    badge: "Dashboard · 1/4",
    title: "Daily Goal & Exam Plan",
    body: "Your daily goal auto-syncs with your exam plan. Tap ▶ Study on any exam row to jump straight into its countdown.",
  },
  {
    id: "distraction-shield",
    route: "/dashboard",
    selector: '[data-tour="distraction-shield"]',
    badge: "Dashboard · 2/4",
    title: "Distraction Shield & Focus Screen",
    body: "Connect the browser extension or PC Guard to track study screen time, block distractions, and turn your calendar green.",
  },
  {
    id: "timer-controls",
    route: "/timer",
    selector: '[data-tour="timer-controls"]',
    badge: "Timer · 3/4",
    title: "Stopwatch (Goal → 0) & Pomodoro",
    body: "Switch between Stopwatch, Pomodoro, Focus Mode, or Pop-Out PiP. Use Goal → 0 to count down toward your exact exam target.",
  },
  {
    id: "friends-social",
    route: "/friends",
    selector: '[data-tour="friends-social"]',
    badge: "Friends · 4/4",
    title: "Friends, Duos & Study Rooms",
    body: "Add friends to compete on Daily/Weekly leaderboards, lock in 2-person Duo Streaks, or study live in Sync-Lock Study Rooms.",
  },
];

export function getActiveGuideTourStep(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(GUIDE_TOUR_STEP_KEY);
    if (raw === null) return null;
    const parsed = Number(raw);
    if (
      Number.isInteger(parsed) &&
      parsed >= 0 &&
      parsed < APP_GUIDE_STEPS.length
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function setActiveGuideTourStep(step: number | null): void {
  if (typeof window === "undefined") return;
  try {
    if (step === null) {
      window.sessionStorage.removeItem(GUIDE_TOUR_STEP_KEY);
    } else {
      const clamped = Math.max(0, Math.min(APP_GUIDE_STEPS.length - 1, step));
      window.sessionStorage.setItem(GUIDE_TOUR_STEP_KEY, String(clamped));
    }
  } catch {
    // Ignore storage errors
  }
}

export function startAppGuideTour(step = 0): void {
  if (typeof window === "undefined") return;
  const clamped = Math.max(0, Math.min(APP_GUIDE_STEPS.length - 1, step));
  setActiveGuideTourStep(clamped);
  window.dispatchEvent(
    new CustomEvent<{ step: number }>(START_APP_GUIDE_TOUR_EVENT, {
      detail: { step: clamped },
    })
  );
}

export function isGuideTourCompleted(userId: string): boolean {
  if (typeof window === "undefined") return true;
  try {
    return (
      window.localStorage.getItem(`studytracker_guide_tour_done_v1_${userId}`) ===
      "1"
    );
  } catch {
    return false;
  }
}

export function markGuideTourCompleted(userId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `studytracker_guide_tour_done_v1_${userId}`,
      "1"
    );
  } catch {
    // Ignore storage errors
  }
}

export function isChecklistDismissed(userId: string): boolean {
  if (typeof window === "undefined") return true;
  try {
    return (
      window.localStorage.getItem(
        `studytracker_getting_started_dismissed_v1_${userId}`
      ) === "1"
    );
  } catch {
    return false;
  }
}

export function markChecklistDismissed(userId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `studytracker_getting_started_dismissed_v1_${userId}`,
      "1"
    );
  } catch {
    // Ignore storage errors
  }
}

export function hasVisitedSocial(userId: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.localStorage.getItem(
        `studytracker_social_visited_v1_${userId}`
      ) === "1"
    );
  } catch {
    return false;
  }
}

export function markSocialVisited(userId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `studytracker_social_visited_v1_${userId}`,
      "1"
    );
  } catch {
    // Ignore storage errors
  }
}
