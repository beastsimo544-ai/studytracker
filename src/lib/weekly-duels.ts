import { computeSessionFocusScore } from "./focus-score.ts";

export type WeeklyDuelMetric = "hours" | "focus_score";

export type WeeklyDuel = {
  id: string;
  opponentId: string;
  metric: WeeklyDuelMetric;
  weekStartKey: string;
  createdAt: string;
};

export type WeeklyDuelSession = {
  user_id: string;
  duration: number;
  created_at: string;
};

export type WeeklyDuelEvaluation = {
  duel: WeeklyDuel;
  mySeconds: number;
  opponentSeconds: number;
  myAvgFocusScore: number;
  opponentAvgFocusScore: number;
  myValue: number;
  opponentValue: number;
  leader: "self" | "opponent" | "tie";
  mySharePct: number;
  marginLabel: string;
  daysLeft: number;
};

const STORAGE_PREFIX = "studytracker_weekly_duels_v1_";
const MAX_DUELS = 5;

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getCurrentWeekBounds(now = new Date()): {
  startMs: number;
  endMs: number;
  weekStartKey: string;
  daysLeft: number;
} {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const day = start.getDay();
  const daysSinceMonday = day === 0 ? 6 : day - 1;
  start.setDate(start.getDate() - daysSinceMonday);

  const end = new Date(start);
  end.setDate(start.getDate() + 7);

  const msLeft = Math.max(0, end.getTime() - now.getTime());
  const daysLeft = Math.max(1, Math.ceil(msLeft / 86_400_000));

  return {
    startMs: start.getTime(),
    endMs: end.getTime(),
    weekStartKey: toLocalDateKey(start),
    daysLeft,
  };
}

function formatHoursCompact(totalSeconds: number): string {
  const mins = Math.floor(Math.max(0, totalSeconds) / 60);
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs > 0 && rem > 0) return `${hrs}h ${rem}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

export function evaluateWeeklyDuel(
  duel: WeeklyDuel,
  mySessions: Array<{ duration: number; created_at: string }>,
  opponentSessions: Array<{ duration: number; created_at: string }>,
  now = new Date()
): WeeklyDuelEvaluation {
  const bounds = getCurrentWeekBounds(now);

  const inWeek = (list: Array<{ duration: number; created_at: string }>) =>
    list.filter((s) => {
      if (!s || s.duration <= 0) return false;
      const ms = Date.parse(s.created_at);
      return Number.isFinite(ms) && ms >= bounds.startMs && ms < bounds.endMs;
    });

  const myWeek = inWeek(mySessions);
  const oppWeek = inWeek(opponentSessions);

  const mySeconds = myWeek.reduce((sum, s) => sum + s.duration, 0);
  const opponentSeconds = oppWeek.reduce((sum, s) => sum + s.duration, 0);

  const avgFocus = (list: Array<{ duration: number }>) => {
    if (list.length === 0) return 0;
    const total = list.reduce(
      (sum, s) => sum + computeSessionFocusScore({ durationSeconds: s.duration }).score,
      0
    );
    return Math.round(total / list.length);
  };

  const myAvgFocusScore = avgFocus(myWeek);
  const opponentAvgFocusScore = avgFocus(oppWeek);

  const myValue = duel.metric === "hours" ? mySeconds : myAvgFocusScore;
  const opponentValue =
    duel.metric === "hours" ? opponentSeconds : opponentAvgFocusScore;

  let leader: "self" | "opponent" | "tie" = "tie";
  if (myValue > opponentValue) leader = "self";
  else if (opponentValue > myValue) leader = "opponent";

  const totalValue = myValue + opponentValue;
  const mySharePct =
    totalValue > 0 ? Math.max(8, Math.min(92, Math.round((myValue / totalValue) * 100))) : 50;

  let marginLabel = "Tied!";
  if (leader !== "tie") {
    const diff = Math.abs(myValue - opponentValue);
    if (duel.metric === "hours") {
      marginLabel =
        leader === "self"
          ? `Leading by ${formatHoursCompact(diff)}`
          : `Behind by ${formatHoursCompact(diff)}`;
    } else {
      marginLabel =
        leader === "self" ? `Leading by +${diff}%` : `Behind by ${diff}%`;
    }
  }

  return {
    duel,
    mySeconds,
    opponentSeconds,
    myAvgFocusScore,
    opponentAvgFocusScore,
    myValue,
    opponentValue,
    leader,
    mySharePct,
    marginLabel,
    daysLeft: bounds.daysLeft,
  };
}

export function loadWeeklyDuels(userId: string): WeeklyDuel[] {
  if (typeof window === "undefined" || !userId) return [];
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (d): d is WeeklyDuel =>
          Boolean(d) &&
          typeof d === "object" &&
          typeof (d as WeeklyDuel).id === "string" &&
          typeof (d as WeeklyDuel).opponentId === "string" &&
          ((d as WeeklyDuel).metric === "hours" ||
            (d as WeeklyDuel).metric === "focus_score")
      )
      .slice(0, MAX_DUELS);
  } catch {
    return [];
  }
}

export function saveWeeklyDuels(userId: string, duels: WeeklyDuel[]): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${userId}`,
      JSON.stringify(duels.slice(0, MAX_DUELS))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function createWeeklyDuel(
  userId: string,
  opponentId: string,
  metric: WeeklyDuelMetric,
  now = new Date()
): WeeklyDuel[] {
  const existing = loadWeeklyDuels(userId);
  const { weekStartKey } = getCurrentWeekBounds(now);
  const filtered = existing.filter((d) => d.opponentId !== opponentId);
  const next: WeeklyDuel[] = [
    {
      id: `duel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      opponentId,
      metric,
      weekStartKey,
      createdAt: now.toISOString(),
    },
    ...filtered,
  ].slice(0, MAX_DUELS);
  saveWeeklyDuels(userId, next);
  return next;
}

export function removeWeeklyDuel(userId: string, duelId: string): WeeklyDuel[] {
  const next = loadWeeklyDuels(userId).filter((d) => d.id !== duelId);
  saveWeeklyDuels(userId, next);
  return next;
}

export type DuelRivalryRecord = {
  wins: number;
  losses: number;
  ties: number;
  lastWeekKey: string;
};

export type DuelRivalryMap = Record<string, DuelRivalryRecord>;

const RIVALRY_STORAGE_PREFIX = "studytracker_duel_rivalry_v1_";

export function loadDuelRivalryRecords(userId: string): DuelRivalryMap {
  if (typeof window === "undefined" || !userId) return {};
  try {
    const raw = window.localStorage.getItem(`${RIVALRY_STORAGE_PREFIX}${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as DuelRivalryMap;
  } catch {
    return {};
  }
}

export function saveDuelRivalryRecords(
  userId: string,
  records: DuelRivalryMap
): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.setItem(
      `${RIVALRY_STORAGE_PREFIX}${userId}`,
      JSON.stringify(records)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function archiveExpiredDuelsPure(
  duels: WeeklyDuel[],
  records: DuelRivalryMap,
  sessionsByUser: Record<string, Array<{ duration: number; created_at: string }>>,
  currentUserId: string,
  now = new Date()
): { duels: WeeklyDuel[]; records: DuelRivalryMap; archivedCount: number } {
  const currentBounds = getCurrentWeekBounds(now);
  const prevWeekRef = new Date(currentBounds.startMs - 86_400_000);
  let archivedCount = 0;
  const nextRecords: DuelRivalryMap = { ...records };

  const nextDuels = duels.map((duel) => {
    if (!duel.weekStartKey || duel.weekStartKey >= currentBounds.weekStartKey) {
      return duel;
    }
    const ev = evaluateWeeklyDuel(
      duel,
      sessionsByUser[currentUserId] ?? [],
      sessionsByUser[duel.opponentId] ?? [],
      prevWeekRef
    );
    const existing = nextRecords[duel.opponentId] ?? {
      wins: 0,
      losses: 0,
      ties: 0,
      lastWeekKey: "",
    };
    if (existing.lastWeekKey !== duel.weekStartKey) {
      if (ev.myValue > 0 || ev.opponentValue > 0) {
        nextRecords[duel.opponentId] = {
          wins: existing.wins + (ev.leader === "self" ? 1 : 0),
          losses: existing.losses + (ev.leader === "opponent" ? 1 : 0),
          ties: existing.ties + (ev.leader === "tie" ? 1 : 0),
          lastWeekKey: duel.weekStartKey,
        };
        archivedCount += 1;
      }
    }
    return { ...duel, weekStartKey: currentBounds.weekStartKey };
  });

  return { duels: nextDuels, records: nextRecords, archivedCount };
}

export function archiveExpiredDuels(
  userId: string,
  sessionsByUser: Record<string, Array<{ duration: number; created_at: string }>>,
  now = new Date()
): { duels: WeeklyDuel[]; records: DuelRivalryMap; archivedCount: number } {
  const existingDuels = loadWeeklyDuels(userId);
  const existingRecords = loadDuelRivalryRecords(userId);
  const result = archiveExpiredDuelsPure(
    existingDuels,
    existingRecords,
    sessionsByUser,
    userId,
    now
  );
  if (
    result.archivedCount > 0 ||
    result.duels.some((d, i) => d.weekStartKey !== existingDuels[i]?.weekStartKey)
  ) {
    saveWeeklyDuels(userId, result.duels);
    saveDuelRivalryRecords(userId, result.records);
  }
  return result;
}
