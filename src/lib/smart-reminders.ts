import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

export const SMART_REMINDERS_STORAGE_KEY = "studytracker_smart_reminders_v1";
export const EXAM_PACE_REMINDER_ID = 9201;
export const STREAK_RISK_REMINDER_ID = 9202;

export type SmartReminderExamInput = {
  title: string;
  subject: string;
  daysLeft: number;
  behindPace: boolean;
  remainingMinutesToday?: number;
};

export type PlannedSmartReminder = {
  id: number;
  title: string;
  body: string;
  at: Date;
};

export function loadSmartRemindersEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(SMART_REMINDERS_STORAGE_KEY);
    return raw !== "0";
  } catch {
    return true;
  }
}

export function saveSmartRemindersEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SMART_REMINDERS_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore storage errors
  }
}

function nextTimeTodayOrTomorrow(now: Date, hour: number, minute: number): Date {
  const target = new Date(now);
  target.setHours(hour, minute, 0, 0);
  if (target.getTime() <= now.getTime() + 60_000) {
    target.setDate(target.getDate() + 1);
  }
  return target;
}

export function computeSmartReminderPlan({
  exams,
  todayStudySeconds,
  currentStreak,
  now = new Date(),
}: {
  exams: SmartReminderExamInput[];
  todayStudySeconds: number;
  currentStreak: number;
  now?: Date;
}): PlannedSmartReminder[] {
  const planned: PlannedSmartReminder[] = [];

  // 1. Most urgent exam within 21 days that is behind daily pace -> 5:00 PM local
  const urgentBehind = exams
    .filter((ex) => ex.behindPace && ex.daysLeft >= 0 && ex.daysLeft <= 21)
    .sort((a, b) => a.daysLeft - b.daysLeft)[0];

  if (urgentBehind) {
    const dayLabel =
      urgentBehind.daysLeft === 0
        ? "exam is today!"
        : urgentBehind.daysLeft === 1
          ? "1 day left!"
          : `${urgentBehind.daysLeft} days left.`;
    const behindText =
      typeof urgentBehind.remainingMinutesToday === "number" &&
      urgentBehind.remainingMinutesToday >= 10
        ? `You have ${Math.round(urgentBehind.remainingMinutesToday)}m left on ${urgentBehind.subject} — ${dayLabel}`
        : `You're behind pace on ${urgentBehind.subject} — ${dayLabel}`;

    planned.push({
      id: EXAM_PACE_REMINDER_ID,
      title: `📚 Exam Pace Check: ${urgentBehind.title}`,
      body: behindText,
      at: nextTimeTodayOrTomorrow(now, 17, 0),
    });
  }

  // 2. Streak-at-risk bedtime nudge when streak >= 2 and < 10m studied today -> 9:00 PM local
  if (currentStreak >= 2 && todayStudySeconds < 600) {
    planned.push({
      id: STREAK_RISK_REMINDER_ID,
      title: `🔥 Keep Your ${currentStreak}-Day Streak Alive`,
      body: "Study just 10 minutes tonight to protect your streak.",
      at: nextTimeTodayOrTomorrow(now, 21, 0),
    });
  }

  return planned;
}

const SYNC_THROTTLE_KEY = "studytracker_smart_reminders_synced_at";
const SYNC_THROTTLE_MS = 2 * 60 * 60 * 1000;

export async function syncLocalSmartReminders(
  plan: PlannedSmartReminder[],
  force = false
): Promise<void> {
  if (typeof window === "undefined") return;
  if (!Capacitor.isNativePlatform()) return;

  if (!loadSmartRemindersEnabled()) {
    try {
      await LocalNotifications.cancel({
        notifications: [
          { id: EXAM_PACE_REMINDER_ID },
          { id: STREAK_RISK_REMINDER_ID },
        ],
      });
    } catch {
      // Ignore cancel errors
    }
    return;
  }

  if (!force) {
    try {
      const last = Number(window.sessionStorage.getItem(SYNC_THROTTLE_KEY) || 0);
      if (Number.isFinite(last) && Date.now() - last < SYNC_THROTTLE_MS) {
        return;
      }
      window.sessionStorage.setItem(SYNC_THROTTLE_KEY, String(Date.now()));
    } catch {
      // Continue
    }
  }

  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== "granted") return;

    await LocalNotifications.cancel({
      notifications: [
        { id: EXAM_PACE_REMINDER_ID },
        { id: STREAK_RISK_REMINDER_ID },
      ],
    });

    if (plan.length === 0) return;

    await LocalNotifications.schedule({
      notifications: plan.map((item) => ({
        id: item.id,
        title: item.title,
        body: item.body,
        schedule: { at: item.at, allowWhileIdle: false },
      })),
    });
  } catch {
    // Non-critical on-device reminder scheduling
  }
}
