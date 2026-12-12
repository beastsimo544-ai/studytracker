import { notifyLocalPrefChanged } from "@/lib/pref-sync-signal";

export type DailyTimeBlock = {
  id: string;
  dateKey: string;
  subject: string;
  startTime: string; // HH:MM
  durationMinutes: number;
  done: boolean;
};

export const TIME_BLOCKS_UPDATED_EVENT = "studytracker-time-blocks-updated";

export function getTodayScheduleKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getStorageKey(userId: string | null): string {
  return `studytracker_time_blocks_v1_${userId || "guest"}`;
}

function dispatchBlocksUpdated() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(TIME_BLOCKS_UPDATED_EVENT));
}

function loadAllBlocks(userId: string | null): DailyTimeBlock[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (b): b is DailyTimeBlock =>
          Boolean(b) &&
          typeof b === "object" &&
          typeof (b as DailyTimeBlock).id === "string" &&
          typeof (b as DailyTimeBlock).dateKey === "string" &&
          typeof (b as DailyTimeBlock).subject === "string" &&
          typeof (b as DailyTimeBlock).startTime === "string"
      )
      .slice(-80);
  } catch {
    return [];
  }
}

function saveAllBlocks(userId: string | null, blocks: DailyTimeBlock[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      getStorageKey(userId),
      JSON.stringify(blocks.slice(-80))
    );
    dispatchBlocksUpdated();
    notifyLocalPrefChanged(userId);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadTodayTimeBlocks(userId: string | null): DailyTimeBlock[] {
  const todayKey = getTodayScheduleKey();
  return loadAllBlocks(userId)
    .filter((b) => b.dateKey === todayKey)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
}

export function addTimeBlock(
  userId: string | null,
  payload: { subject: string; startTime: string; durationMinutes: number }
): DailyTimeBlock[] {
  const todayKey = getTodayScheduleKey();
  const others = loadAllBlocks(userId).filter((b) => b.dateKey === todayKey);
  const newBlock: DailyTimeBlock = {
    id: `tb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    dateKey: todayKey,
    subject: payload.subject.trim().slice(0, 80) || "Study",
    startTime: /^\d{2}:\d{2}$/.test(payload.startTime)
      ? payload.startTime
      : "09:00",
    durationMinutes: Math.max(
      15,
      Math.min(360, Math.round(payload.durationMinutes) || 60)
    ),
    done: false,
  };
  const next = [...others, newBlock].sort((a, b) =>
    a.startTime.localeCompare(b.startTime)
  );
  saveAllBlocks(userId, next);
  return next;
}

export function toggleTimeBlockDone(
  userId: string | null,
  blockId: string
): DailyTimeBlock[] {
  const todayKey = getTodayScheduleKey();
  const next = loadAllBlocks(userId)
    .filter((b) => b.dateKey === todayKey)
    .map((b) => (b.id === blockId ? { ...b, done: !b.done } : b));
  saveAllBlocks(userId, next);
  return next;
}

export function deleteTimeBlock(
  userId: string | null,
  blockId: string
): DailyTimeBlock[] {
  const todayKey = getTodayScheduleKey();
  const next = loadAllBlocks(userId).filter(
    (b) => b.dateKey === todayKey && b.id !== blockId
  );
  saveAllBlocks(userId, next);
  return next;
}

function minutesToHHMM(totalMins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 45, Math.round(totalMins)));
  const h = String(Math.floor(clamped / 60)).padStart(2, "0");
  const m = String(clamped % 60).padStart(2, "0");
  return `${h}:${m}`;
}

export function autoGenerateBlocksFromExamPlan(
  userId: string | null,
  items: Array<{ subject: string; minutes: number }>
): DailyTimeBlock[] {
  const todayKey = getTodayScheduleKey();
  const now = new Date();
  const currentMins = now.getHours() * 60 + now.getMinutes();
  // Start next block rounded up to the next 30-min boundary (or 09:00 if early)
  let cursorMins = Math.max(9 * 60, Math.ceil((currentMins + 10) / 30) * 30);
  if (cursorMins >= 22 * 60) cursorMins = 9 * 60;

  const valid = items.filter((i) => i.subject.trim() && i.minutes > 0).slice(0, 6);
  const generated: DailyTimeBlock[] = valid.map((item, idx) => {
    const dur = Math.max(25, Math.min(180, Math.round(item.minutes)));
    const block: DailyTimeBlock = {
      id: `tb_auto_${Date.now()}_${idx}`,
      dateKey: todayKey,
      subject: item.subject.trim(),
      startTime: minutesToHHMM(cursorMins),
      durationMinutes: dur,
      done: false,
    };
    cursorMins = Math.min(23 * 60, cursorMins + dur + 15);
    return block;
  });

  saveAllBlocks(userId, generated);
  return generated;
}

export function parseHHMMToTodayMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
  return h * 60 + m;
}

export function getUpcomingBlockWithinMinutes(
  userId: string | null,
  windowMinutes = 5,
  now: Date = new Date()
): DailyTimeBlock | null {
  const blocks = loadTodayTimeBlocks(userId);
  const nowMins = now.getHours() * 60 + now.getMinutes();
  for (const b of blocks) {
    if (b.done) continue;
    const startMins = parseHHMMToTodayMinutes(b.startTime);
    const diff = startMins - nowMins;
    if (diff >= 0 && diff <= windowMinutes) {
      return b;
    }
  }
  return null;
}
