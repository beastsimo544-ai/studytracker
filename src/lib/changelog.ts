export type ChangelogItem = {
  icon: string;
  title: string;
  detail: string;
  href?: string;
};

export type ReleaseChangelog = {
  headline: string;
  subtitle: string;
  items: ChangelogItem[];
};

const LAST_SEEN_VERSION_KEY = "studytracker_last_seen_version_v1";
export const OPEN_WHATS_NEW_EVENT = "open-studytracker-whats-new";

export const LATEST_RELEASE_HIGHLIGHTS: ReleaseChangelog = {
  headline: "What's New in StudyTracker",
  subtitle: "Faster workflows, smarter exam planning, and social accountability.",
  items: [
    {
      icon: "📚",
      title: "Exam Syllabus Checklists & Forecasts",
      detail: "Break each exam into chapters/TDs and track live Ahead / Behind pace status.",
      href: "/dashboard",
    },
    {
      icon: "🔁",
      title: "Spaced-Repetition Review Queue",
      detail: "Schedule 1d / 3d / 7d reviews right after tough study sessions.",
      href: "/timer",
    },
    {
      icon: "🔥",
      title: "Duo Accountability Streaks & Friend Cheers",
      detail: "Lock in shared daily study streaks with a partner and send 1-tap cheers.",
      href: "/friends",
    },
    {
      icon: "✨",
      title: "Monthly Study Wrapped Cards (9:16)",
      detail: "Generate a monthly recap Story card with peak focus hour & top subjects.",
      href: "/dashboard",
    },
    {
      icon: "⌘",
      title: "Command Palette (⌘K), Presets & Floating Mini-Timer",
      detail: "Jump to any subject in 2 keystrokes, pop out a PiP timer, and sync offline sessions automatically.",
      href: "/timer",
    },
  ],
};

export function shouldShowWhatsNew(currentVersion: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const seen = window.localStorage.getItem(LAST_SEEN_VERSION_KEY);
    return seen !== currentVersion;
  } catch {
    return false;
  }
}

export function markWhatsNewSeen(currentVersion: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAST_SEEN_VERSION_KEY, currentVersion);
  } catch {
    // Ignore storage quota errors
  }
}

export function openWhatsNewModal(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_WHATS_NEW_EVENT));
}
