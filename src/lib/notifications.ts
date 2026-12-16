import { Capacitor } from "@capacitor/core";
import {
  LocalNotifications,
  type LocalNotificationSchema,
} from "@capacitor/local-notifications";
import {
  formatPhilosopherQuote,
  getPhilosopherQuoteForSlot,
} from "@/lib/philosopher-quotes";
import {
  getIosWebPushState,
  isIosDevice,
  isStandalonePwaMode,
} from "@/lib/ios-pwa";
import { notifyLocalPrefChanged } from "@/lib/pref-sync-signal";
import {
  clearAndroidLiveTimerNotification,
  showAndroidLiveTimerNotification,
} from "@/lib/android-screen-time";

export type NotificationPermissionState =
  | "granted"
  | "denied"
  | "prompt"
  | "requires_ios_install"
  | "unsupported";

export type NotificationPrefs = {
  allNotificationsMuted: boolean;
  hourlyStartReminderEnabled: boolean;
  hourlyStartMorningTime: string; // "HH:MM", e.g. "08:00"
  motivationQuotesEnabled: boolean;
  dailyReminderEnabled: boolean;
  dailyReminderTime: string; // "HH:MM", e.g. "19:00"
  streakSaverEnabled: boolean;
  examRemindersEnabled: boolean;
  friendLiveAlertsEnabled: boolean;
  appUpdateAlertsEnabled: boolean;
  weeklyRecapEnabled: boolean;
};

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  allNotificationsMuted: false,
  hourlyStartReminderEnabled: true,
  hourlyStartMorningTime: "08:00",
  motivationQuotesEnabled: true,
  dailyReminderEnabled: false,
  dailyReminderTime: "19:00",
  streakSaverEnabled: true,
  examRemindersEnabled: true,
  friendLiveAlertsEnabled: true,
  appUpdateAlertsEnabled: true,
  weeklyRecapEnabled: true,
};

const PREFS_STORAGE_KEY = "studyNotificationPrefs";
export const STUDY_STARTED_TODAY_EVENT = "study-started-today";

// Notification ID ranges (must be 32-bit integers on Android)
const ID_ONGOING_TIMER = 1001;
const ID_POMODORO_END = 1002;
const ID_BREAK_ALARM = 1003;
const ID_DAILY_REMINDER = 2001;
const ID_STREAK_SAVER = 2002;
const ID_APP_UPDATE = 2003;
const ID_WEEKLY_RECAP = 2004;
const ID_HOURLY_START_BASE = 2100;
const ID_HOURLY_START_MAX = 2199;
const ID_QUOTE_BASE = 2200;
const ID_QUOTE_MAX = 2230;
const ID_EXAM_BASE = 3000;
const ID_EXAM_MAX = 3099;

export const BREAK_ALARM_CHANNEL_ID = "studytracker_break_alarm_v2";
export const STUDY_REMINDERS_CHANNEL_ID = "studytracker_reminders_v1";

export function formatBreakDurationLabel(totalMinutes: number): string {
  const safe = Math.max(1, Math.round(totalMinutes) || 1);
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;

  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function loadNotificationPrefs(): NotificationPrefs {
  if (typeof window === "undefined") return DEFAULT_NOTIFICATION_PREFS;
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_NOTIFICATION_PREFS;
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return {
      allNotificationsMuted:
        typeof parsed.allNotificationsMuted === "boolean"
          ? parsed.allNotificationsMuted
          : DEFAULT_NOTIFICATION_PREFS.allNotificationsMuted,
      hourlyStartReminderEnabled:
        typeof parsed.hourlyStartReminderEnabled === "boolean"
          ? parsed.hourlyStartReminderEnabled
          : DEFAULT_NOTIFICATION_PREFS.hourlyStartReminderEnabled,
      hourlyStartMorningTime:
        typeof parsed.hourlyStartMorningTime === "string" &&
        /^\d{2}:\d{2}$/.test(parsed.hourlyStartMorningTime)
          ? parsed.hourlyStartMorningTime
          : DEFAULT_NOTIFICATION_PREFS.hourlyStartMorningTime,
      motivationQuotesEnabled:
        typeof parsed.motivationQuotesEnabled === "boolean"
          ? parsed.motivationQuotesEnabled
          : DEFAULT_NOTIFICATION_PREFS.motivationQuotesEnabled,
      dailyReminderEnabled:
        typeof parsed.dailyReminderEnabled === "boolean"
          ? parsed.dailyReminderEnabled
          : DEFAULT_NOTIFICATION_PREFS.dailyReminderEnabled,
      dailyReminderTime:
        typeof parsed.dailyReminderTime === "string" &&
        /^\d{2}:\d{2}$/.test(parsed.dailyReminderTime)
          ? parsed.dailyReminderTime
          : DEFAULT_NOTIFICATION_PREFS.dailyReminderTime,
      streakSaverEnabled:
        typeof parsed.streakSaverEnabled === "boolean"
          ? parsed.streakSaverEnabled
          : DEFAULT_NOTIFICATION_PREFS.streakSaverEnabled,
      examRemindersEnabled:
        typeof parsed.examRemindersEnabled === "boolean"
          ? parsed.examRemindersEnabled
          : DEFAULT_NOTIFICATION_PREFS.examRemindersEnabled,
      friendLiveAlertsEnabled:
        typeof parsed.friendLiveAlertsEnabled === "boolean"
          ? parsed.friendLiveAlertsEnabled
          : DEFAULT_NOTIFICATION_PREFS.friendLiveAlertsEnabled,
      appUpdateAlertsEnabled:
        typeof parsed.appUpdateAlertsEnabled === "boolean"
          ? parsed.appUpdateAlertsEnabled
          : DEFAULT_NOTIFICATION_PREFS.appUpdateAlertsEnabled,
      weeklyRecapEnabled:
        typeof parsed.weeklyRecapEnabled === "boolean"
          ? parsed.weeklyRecapEnabled
          : DEFAULT_NOTIFICATION_PREFS.weeklyRecapEnabled,
    };
  } catch {
    return DEFAULT_NOTIFICATION_PREFS;
  }
}

export function isAllNotificationsMuted(): boolean {
  return loadNotificationPrefs().allNotificationsMuted;
}

export function saveNotificationPrefs(prefs: NotificationPrefs) {
  if (typeof window === "undefined") return;
  localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  window.dispatchEvent(
    new CustomEvent("study-notification-prefs-changed", { detail: prefs })
  );
  notifyLocalPrefChanged();
}

export async function cancelAllSystemNotifications(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  const cancelIds = [
    { id: ID_ONGOING_TIMER },
    { id: ID_POMODORO_END },
    { id: ID_BREAK_ALARM },
    { id: ID_DAILY_REMINDER },
    { id: ID_STREAK_SAVER },
    { id: ID_APP_UPDATE },
    { id: ID_WEEKLY_RECAP },
  ];
  for (let id = ID_HOURLY_START_BASE; id <= ID_HOURLY_START_MAX; id += 1) {
    cancelIds.push({ id });
  }
  for (let id = ID_QUOTE_BASE; id <= ID_QUOTE_MAX; id += 1) {
    cancelIds.push({ id });
  }
  for (let id = ID_EXAM_BASE; id <= ID_EXAM_MAX; id += 1) {
    cancelIds.push({ id });
  }

  try {
    await LocalNotifications.cancel({ notifications: cancelIds });
  } catch {
    // Ignore
  }

  try {
    await LocalNotifications.removeAllDeliveredNotifications();
  } catch {
    // Ignore
  }
}

export async function getNotificationPermissionState(): Promise<NotificationPermissionState> {
  if (typeof window === "undefined") return "unsupported";

  if (Capacitor.isNativePlatform()) {
    try {
      const status = await LocalNotifications.checkPermissions();
      if (status.display === "granted") return "granted";
      if (status.display === "denied") return "denied";
      return "prompt";
    } catch {
      return "unsupported";
    }
  }

  const nav = window.navigator;
  const iosState = getIosWebPushState({
    isIos: isIosDevice(nav.userAgent || "", nav.platform, nav.maxTouchPoints),
    isStandalone: isStandalonePwaMode(),
    hasNotificationApi: "Notification" in window,
  });
  if (iosState === "requires_standalone") return "requires_ios_install";
  if (iosState === "unsupported") return "unsupported";

  if (Notification.permission === "granted") return "granted";
  if (Notification.permission === "denied") return "denied";
  return "prompt";
}

export async function requestNotificationPermissions(options?: {
  userInitiated?: boolean;
}): Promise<boolean> {
  if (typeof window === "undefined") return false;

  if (Capacitor.isNativePlatform()) {
    try {
      const current = await LocalNotifications.checkPermissions();
      if (current.display === "granted") return true;
      const requested = await LocalNotifications.requestPermissions();
      return requested.display === "granted";
    } catch {
      return false;
    }
  }

  const nav = window.navigator;
  const isIos = isIosDevice(
    nav.userAgent || "",
    nav.platform,
    nav.maxTouchPoints
  );
  if (isIos && !isStandalonePwaMode()) {
    return false;
  }

  if (!("Notification" in window)) return false;
  if (Notification.permission === "granted") return true;
  if (isIos && !options?.userInitiated) {
    return false;
  }
  const res = await Notification.requestPermission();
  return res === "granted";
}

export async function getExactAlarmPermissionState(): Promise<
  "granted" | "prompt" | "denied" | "unsupported"
> {
  if (
    typeof window === "undefined" ||
    !Capacitor.isNativePlatform() ||
    Capacitor.getPlatform() !== "android"
  ) {
    return "unsupported";
  }

  try {
    const status = await LocalNotifications.checkExactNotificationSetting();
    if (status.exact_alarm === "granted") return "granted";
    if (status.exact_alarm === "denied") return "denied";
    return "prompt";
  } catch {
    return "unsupported";
  }
}

export async function openExactAlarmSettings(): Promise<
  "granted" | "prompt" | "denied" | "unsupported"
> {
  if (
    typeof window === "undefined" ||
    !Capacitor.isNativePlatform() ||
    Capacitor.getPlatform() !== "android"
  ) {
    return "unsupported";
  }

  try {
    const status = await LocalNotifications.changeExactNotificationSetting();
    if (status.exact_alarm === "granted") return "granted";
    if (status.exact_alarm === "denied") return "denied";
    return "prompt";
  } catch {
    return "unsupported";
  }
}

export async function ensureStudyRemindersChannel(): Promise<void> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") {
    return;
  }

  try {
    await LocalNotifications.createChannel({
      id: STUDY_REMINDERS_CHANNEL_ID,
      name: "Study Reminders & Quotes",
      description:
        "Hourly start-studying nudges, motivating philosopher quotes, and daily exam countdowns",
      importance: 4,
      visibility: 1,
      vibration: true,
    });
  } catch {
    // Ignore channel creation errors on older Android versions
  }
}

export async function sendInstantSystemNotification(options: {
  title: string;
  body: string;
  id?: number;
  extra?: Record<string, unknown>;
}) {
  if (typeof window === "undefined") return;
  if (isAllNotificationsMuted()) return;

  const notifId = options.id ?? Math.floor(4000 + Math.random() * 50000);

  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== "granted") return;

      await ensureStudyRemindersChannel();

      await LocalNotifications.schedule({
        notifications: [
          {
            id: notifId,
            channelId: STUDY_REMINDERS_CHANNEL_ID,
            title: options.title,
            body: options.body,
            largeBody: options.body,
            foreground: true,
            isExactNotification: false,
            ...(options.extra ? { extra: options.extra } : {}),
          },
        ],
      });
    } catch {
      // Ignore if unavailable
    }
    return;
  }

  if ("Notification" in window && Notification.permission === "granted") {
    try {
      new Notification(options.title, {
        body: options.body,
        icon: "/icon.svg",
      });
    } catch {
      // Ignore browser notification errors
    }
  }
}

export async function sendAppUpdateSystemNotification(options: {
  version: string;
  notes?: string;
  apkUrl: string;
}) {
  const title = `StudyTracker Update Available (v${options.version}) ⬆️`;
  const body = options.notes
    ? `Tap to download the latest update: ${options.notes}`
    : "A new version of StudyTracker is ready. Tap to download the latest update.";

  await sendInstantSystemNotification({
    id: ID_APP_UPDATE,
    title,
    body,
    extra: {
      type: "app_update",
      apkUrl: options.apkUrl,
      version: options.version,
    },
  });
}

export type OngoingTimerNotificationOptions = {
  subject: string;
  modeLabel: string;
  goalLabel: string;
  chronometerBaseMs: number;
  isCountDown?: boolean;
  isBreak?: boolean;
  isOvertime?: boolean;
  progressPercent?: number;
};

export async function showOngoingTimerNotification(
  options: OngoingTimerNotificationOptions
) {
  if (!Capacitor.isNativePlatform()) return;
  if (isAllNotificationsMuted()) return;

  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== "granted") return;

    const cleanSubject = options.subject.trim() || "Study";
    const title = options.isBreak
      ? `☕ ${options.modeLabel}`
      : options.isOvertime
        ? `🍅 ${cleanSubject} · Extra Time`
        : `📚 ${cleanSubject} · ${options.modeLabel}`;
    const body = options.goalLabel;
    const subText = options.isBreak
      ? "On Break"
      : options.isOvertime
        ? "Extra Time"
        : "Focus Active";
    const progressPercent =
      typeof options.progressPercent === "number" &&
      Number.isFinite(options.progressPercent)
        ? Math.max(0, Math.min(100, Math.round(options.progressPercent)))
        : -1;

    const handledNatively = await showAndroidLiveTimerNotification({
      title,
      body,
      subText,
      chronometerBaseMs: Math.round(options.chronometerBaseMs),
      isCountDown: Boolean(options.isCountDown),
      isBreak: Boolean(options.isBreak),
      progressPercent,
    });

    if (handledNatively) {
      return;
    }

    await LocalNotifications.schedule({
      notifications: [
        {
          id: ID_ONGOING_TIMER,
          title,
          body,
          ongoing: true,
          autoCancel: false,
          isExactNotification: false,
        },
      ],
    });
  } catch {
    // Ignore
  }
}

export async function clearOngoingTimerNotification() {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await clearAndroidLiveTimerNotification();
    await LocalNotifications.cancel({
      notifications: [{ id: ID_ONGOING_TIMER }],
    });
  } catch {
    // Ignore
  }
}

export async function schedulePomodoroFinishNotification(options: {
  endTimestampMs: number;
  isBreak: boolean;
  subject: string;
  durationMinutes: number;
}) {
  if (!Capacitor.isNativePlatform()) return;
  if (isAllNotificationsMuted()) {
    await cancelPomodoroFinishNotification();
    return;
  }

  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== "granted") return;

    await LocalNotifications.cancel({
      notifications: [{ id: ID_POMODORO_END }],
    });

    if (options.endTimestampMs <= Date.now() + 1000) return;

    await ensureBreakAlarmChannel();
    const canExact = (await getExactAlarmPermissionState()) === "granted";

    await LocalNotifications.schedule({
      notifications: [
        {
          id: ID_POMODORO_END,
          channelId: BREAK_ALARM_CHANNEL_ID,
          sound: "calm_break_alarm.wav",
          title: options.isBreak
            ? "Break Finished! ⏰"
            : `Focus Complete (${options.durationMinutes}m)! 🍅`,
          body: options.isBreak
            ? "Ready to jump into your next study block?"
            : `Great job studying ${options.subject}! Counting extra time until you launch your break or finish.`,
          foreground: true,
          isExactNotification: canExact,
          schedule: {
            at: new Date(options.endTimestampMs),
            allowWhileIdle: true,
          },
        },
      ],
    });
  } catch {
    // Ignore
  }
}

export async function cancelPomodoroFinishNotification() {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await LocalNotifications.cancel({
      notifications: [{ id: ID_POMODORO_END }],
    });
  } catch {
    // Ignore
  }
}

export async function ensureBreakAlarmChannel(): Promise<void> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") {
    return;
  }

  try {
    await LocalNotifications.createChannel({
      id: BREAK_ALARM_CHANNEL_ID,
      name: "Break Alarm",
      description: "Calm alarm reminders when your study break finishes",
      importance: 5,
      visibility: 1,
      sound: "calm_break_alarm.wav",
      vibration: true,
    });
  } catch {
    // Ignore channel creation failures
  }
}

export async function scheduleBreakAlarmNotification(options: {
  endTimestampMs: number;
  durationMinutes: number;
  subject?: string;
}): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (isAllNotificationsMuted()) return false;

  if (!Capacitor.isNativePlatform()) {
    try {
      return await requestNotificationPermissions({ userInitiated: false });
    } catch {
      return false;
    }
  }

  try {
    const granted = await requestNotificationPermissions();
    if (!granted) return false;

    await ensureBreakAlarmChannel();
    const canExact = (await getExactAlarmPermissionState()) === "granted";

    await LocalNotifications.cancel({
      notifications: [{ id: ID_BREAK_ALARM }],
    });

    const targetMs = Math.max(Date.now() + 1000, options.endTimestampMs);
    const durationLabel = formatBreakDurationLabel(options.durationMinutes);
    const body = options.subject
      ? `Your ${durationLabel} break is over. Ready to return to ${options.subject}?`
      : `Your ${durationLabel} break is over. Ready to get back into focus?`;

    await LocalNotifications.schedule({
      notifications: [
        {
          id: ID_BREAK_ALARM,
          channelId: BREAK_ALARM_CHANNEL_ID,
          title: "Break Complete — Time to Study",
          body,
          sound: "calm_break_alarm.wav",
          foreground: true,
          isExactNotification: canExact,
          schedule: {
            at: new Date(targetMs),
            allowWhileIdle: true,
          },
          extra: {
            type: "break_alarm",
            subject: options.subject ?? "",
          },
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

export async function cancelBreakAlarmNotification(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await LocalNotifications.cancel({
      notifications: [{ id: ID_BREAK_ALARM }],
    });
  } catch {
    // Ignore
  }

  try {
    await LocalNotifications.removeDeliveredNotificationsById({
      ids: [ID_BREAK_ALARM],
    });
  } catch {
    // Ignore
  }
}

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function markStudyStartedToday(userId: string): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    localStorage.setItem(`studyStartedToday_${userId}`, getLocalDateKey());
    window.dispatchEvent(new Event(STUDY_STARTED_TODAY_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function hasStartedStudyingTodayLocally(userId: string | null): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (
      userId &&
      localStorage.getItem(`studyStartedToday_${userId}`) === getLocalDateKey()
    ) {
      return true;
    }
    const rawTimer = localStorage.getItem("studyTimer");
    if (rawTimer) {
      const parsed = JSON.parse(rawTimer) as {
        isRunning?: boolean;
        startedAt?: number | null;
      };
      if (parsed.isRunning === true || parsed.startedAt != null) {
        return true;
      }
    }
  } catch {
    // Ignore storage / parse errors
  }
  return false;
}

export function buildDailyExamCountdownMessage(
  exams: { title: string; subject: string | null; exam_date: string }[],
  referenceDate: Date = new Date()
): { title: string; body: string; daysUntilNearest: number } | null {
  const refMidnight = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    0,
    0,
    0,
    0
  );
  const refMs = refMidnight.getTime();

  const upcoming = exams
    .map((exam) => {
      const parts = exam.exam_date.split("-").map(Number);
      if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
        return null;
      }
      const targetMidnight = new Date(
        parts[0],
        parts[1] - 1,
        parts[2],
        0,
        0,
        0,
        0
      );
      const diffDays = Math.round(
        (targetMidnight.getTime() - refMs) / 86_400_000
      );
      if (!Number.isFinite(diffDays) || diffDays < 0) return null;
      const label = exam.title?.trim() || exam.subject?.trim() || "Exam";
      return { label, diffDays };
    })
    .filter((item): item is { label: string; diffDays: number } => item !== null)
    .sort((a, b) => a.diffDays - b.diffDays);

  if (upcoming.length === 0) return null;

  const nearest = upcoming[0];
  const title =
    nearest.diffDays === 0
      ? "Exam Day — Good Luck! 🍀"
      : nearest.diffDays === 1
        ? "Exam Tomorrow! 📝"
        : "Exam Countdown 📅";

  const formatDays = (days: number, compact = false) => {
    if (days === 0) return "Today!";
    if (days === 1) return compact ? "1d left" : "1 day left";
    return compact ? `${days}d left` : `${days} days left`;
  };

  let body: string;
  if (upcoming.length === 1) {
    body = `${upcoming[0].label}: ${formatDays(upcoming[0].diffDays)}`;
  } else if (upcoming.length === 2) {
    body = `${upcoming[0].label}: ${formatDays(upcoming[0].diffDays)} · ${upcoming[1].label}: ${formatDays(upcoming[1].diffDays)}`;
  } else {
    body = `${upcoming[0].label}: ${formatDays(upcoming[0].diffDays, true)} · ${upcoming[1].label}: ${formatDays(upcoming[1].diffDays, true)} · +${upcoming.length - 2} more`;
  }

  return {
    title,
    body,
    daysUntilNearest: nearest.diffDays,
  };
}

function parseClockTime(raw: string | undefined, fallbackHour = 8, fallbackMinute = 0) {
  const [hh, mm] = (raw || "").split(":").map(Number);
  const hour =
    Number.isFinite(hh) && hh >= 0 && hh <= 23 ? hh : fallbackHour;
  const minute =
    Number.isFinite(mm) && mm >= 0 && mm <= 59 ? mm : fallbackMinute;
  return { hour, minute };
}

export async function syncDailyAndStreakSchedules(options: {
  prefs: NotificationPrefs;
  currentStreak?: number;
  studiedToday?: boolean;
}) {
  if (!Capacitor.isNativePlatform()) return;

  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== "granted") return;

    await ensureStudyRemindersChannel();
    const canExact = (await getExactAlarmPermissionState()) === "granted";

    // Cancel existing daily + streak + hourly start-studying + quote + weekly recap schedules first
    const cancelIds = [
      { id: ID_DAILY_REMINDER },
      { id: ID_STREAK_SAVER },
      { id: ID_WEEKLY_RECAP },
    ];
    for (let id = ID_HOURLY_START_BASE; id <= ID_HOURLY_START_MAX; id += 1) {
      cancelIds.push({ id });
    }
    for (let id = ID_QUOTE_BASE; id <= ID_QUOTE_MAX; id += 1) {
      cancelIds.push({ id });
    }
    await LocalNotifications.cancel({ notifications: cancelIds });

    if (options.prefs.allNotificationsMuted) return;

    const toSchedule: LocalNotificationSchema[] = [];

    if (options.prefs.hourlyStartReminderEnabled) {
      const now = new Date();
      const nowMs = now.getTime();
      const { hour: startHour, minute: startMinute } = parseClockTime(
        options.prefs.hourlyStartMorningTime,
        8,
        0
      );
      let nextId = ID_HOURLY_START_BASE;

      const scheduleDaySlots = (dayOffset: number) => {
        for (let hour = startHour; hour <= 22; hour += 1) {
          if (nextId > ID_HOURLY_START_MAX) break;
          const slotDate = new Date(
            now.getFullYear(),
            now.getMonth(),
            now.getDate() + dayOffset,
            hour,
            startMinute,
            0,
            0
          );
          if (slotDate.getTime() <= nowMs) continue;
          const quote = getPhilosopherQuoteForSlot(
            getLocalDateKey(slotDate),
            hour
          );
          const quoteFormatted = formatPhilosopherQuote(quote);
          toSchedule.push({
            id: nextId,
            channelId: STUDY_REMINDERS_CHANNEL_ID,
            title: "Time to Start Studying 📚",
            body: quoteFormatted,
            largeBody: `${quoteFormatted}\n\nYou haven't started studying yet today — open the timer and start your first session!`,
            summaryText: quote.author,
            foreground: true,
            isExactNotification: canExact,
            schedule: { at: slotDate, allowWhileIdle: true },
            extra: { route: "/timer" },
          });
          nextId += 1;
        }
      };

      if (!options.studiedToday) {
        scheduleDaySlots(0);
      }
      scheduleDaySlots(1);
      scheduleDaySlots(2);
    }

    if (options.prefs.motivationQuotesEnabled) {
      const now = new Date();
      const nowMs = now.getTime();
      let nextQuoteId = ID_QUOTE_BASE;

      for (let dayOffset = 0; dayOffset < 14; dayOffset += 1) {
        if (nextQuoteId > ID_QUOTE_MAX) break;
        const slotDate = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate() + dayOffset,
          13,
          0,
          0,
          0
        );
        if (slotDate.getTime() <= nowMs) continue;
        const quote = getPhilosopherQuoteForSlot(
          `daily-quote-${getLocalDateKey(slotDate)}`,
          dayOffset
        );
        toSchedule.push({
          id: nextQuoteId,
          channelId: STUDY_REMINDERS_CHANNEL_ID,
          title: `Daily Philosophy · ${quote.author} ✨`,
          body: `"${quote.text}"`,
          largeBody: `"${quote.text}"\n— ${quote.author}`,
          summaryText: "Daily Motivation",
          foreground: true,
          isExactNotification: canExact,
          schedule: { at: slotDate, allowWhileIdle: true },
          extra: { route: "/timer" },
        });
        nextQuoteId += 1;
      }
    }

    if (options.prefs.dailyReminderEnabled) {
      const [hh, mm] = options.prefs.dailyReminderTime.split(":").map(Number);
      toSchedule.push({
        id: ID_DAILY_REMINDER,
        channelId: STUDY_REMINDERS_CHANNEL_ID,
        title: "Time to Study! 📚",
        body: "Start a study session on StudyTracker to stay on track with your daily goal.",
        largeBody:
          "Start a study session on StudyTracker to stay on track with your daily goal.",
        foreground: true,
        isExactNotification: canExact,
        schedule: {
          on: {
            hour: Number.isFinite(hh) ? hh : 19,
            minute: Number.isFinite(mm) ? mm : 0,
          },
          repeats: true,
        },
      });
    }

    if (options.prefs.streakSaverEnabled && (options.currentStreak ?? 0) > 0) {
      const now = new Date();
      const target = new Date(now);
      target.setHours(20, 30, 0, 0);

      // If user already studied today or it's already past 20:30, schedule for tomorrow 20:30
      if (options.studiedToday || target.getTime() <= now.getTime()) {
        target.setDate(target.getDate() + 1);
      }

      const nextStreakCount = options.studiedToday
        ? options.currentStreak ?? 1
        : options.currentStreak ?? 1;

      toSchedule.push({
        id: ID_STREAK_SAVER,
        channelId: STUDY_REMINDERS_CHANNEL_ID,
        title: `Protect Your ${nextStreakCount}-Day Streak! 🔥`,
        body: "Log a quick study session before midnight to keep your streak alive.",
        largeBody:
          "Log a quick study session before midnight to keep your streak alive.",
        foreground: true,
        isExactNotification: canExact,
        schedule: {
          at: target,
          allowWhileIdle: true,
        },
      });
    }

    if (options.prefs.weeklyRecapEnabled) {
      const now = new Date();
      const sunday = new Date(now);
      const dayOfWeek = sunday.getDay(); // 0 = Sunday
      const daysUntilSunday = dayOfWeek === 0 ? 0 : 7 - dayOfWeek;
      sunday.setDate(sunday.getDate() + daysUntilSunday);
      sunday.setHours(19, 0, 0, 0);
      if (sunday.getTime() <= now.getTime()) {
        sunday.setDate(sunday.getDate() + 7);
      }

      toSchedule.push({
        id: ID_WEEKLY_RECAP,
        channelId: STUDY_REMINDERS_CHANNEL_ID,
        title: "Sunday Weekly Study Recap 📊",
        body: "Review your weekly study hours, top subject, and upcoming exams for the week ahead.",
        largeBody:
          "Review your weekly study hours, top subject, and upcoming exams for the week ahead on StudyTracker.",
        foreground: true,
        isExactNotification: canExact,
        schedule: {
          at: sunday,
          allowWhileIdle: true,
        },
        extra: { route: "/dashboard" },
      });
    }

    if (toSchedule.length > 0) {
      await LocalNotifications.schedule({ notifications: toSchedule });
    }
  } catch {
    // Ignore
  }
}

export async function syncExamReminderSchedules(
  exams: { title: string; subject: string | null; exam_date: string }[],
  enabled: boolean,
  morningTime: string = "08:00"
) {
  if (!Capacitor.isNativePlatform()) return;

  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== "granted") return;

    await ensureStudyRemindersChannel();
    const canExact = (await getExactAlarmPermissionState()) === "granted";

    const cancelIds = [];
    for (let id = ID_EXAM_BASE; id <= ID_EXAM_MAX; id += 1) {
      cancelIds.push({ id });
    }
    await LocalNotifications.cancel({ notifications: cancelIds });

    if (!enabled || isAllNotificationsMuted() || exams.length === 0) return;

    const now = new Date();
    const nowMs = now.getTime();
    const { hour, minute } = parseClockTime(morningTime, 8, 0);
    const notifications: LocalNotificationSchema[] = [];
    let nextId = ID_EXAM_BASE;

    for (let dayOffset = 0; dayOffset < 14; dayOffset += 1) {
      if (nextId > ID_EXAM_MAX) break;
      const slotDate = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + dayOffset,
        hour,
        minute,
        0,
        0
      );
      if (slotDate.getTime() <= nowMs) continue;

      const msg = buildDailyExamCountdownMessage(exams, slotDate);
      if (!msg) break;

      notifications.push({
        id: nextId,
        channelId: STUDY_REMINDERS_CHANNEL_ID,
        title: msg.title,
        body: msg.body,
        largeBody: msg.body,
        foreground: true,
        isExactNotification: canExact,
        schedule: { at: slotDate, allowWhileIdle: true },
        extra: { route: "/dashboard" },
      });
      nextId += 1;
    }

    if (notifications.length > 0) {
      await LocalNotifications.schedule({ notifications });
    }
  } catch {
    // Ignore
  }
}
