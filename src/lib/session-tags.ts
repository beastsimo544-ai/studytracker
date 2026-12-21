export type SessionReflectionTagId =
  | "deep_flow"
  | "exam_drill"
  | "tough_topic"
  | "light_review"
  | "breakthrough"
  | "low_energy";

export type SessionReflectionTagMeta = {
  id: SessionReflectionTagId;
  emoji: string;
  label: string;
  badgeClass: string;
  activeClass: string;
};

export const SESSION_REFLECTION_TAGS: SessionReflectionTagMeta[] = [
  {
    id: "deep_flow",
    emoji: "🔥",
    label: "Deep Flow",
    badgeClass: "border-emerald-500/35 bg-emerald-500/12 text-emerald-200",
    activeClass:
      "border-emerald-400/60 bg-emerald-500/20 text-emerald-100 shadow-[0_0_12px_rgba(16,185,129,0.2)]",
  },
  {
    id: "exam_drill",
    emoji: "🎯",
    label: "Exam Drill",
    badgeClass: "border-sky-500/35 bg-sky-500/12 text-sky-200",
    activeClass:
      "border-sky-400/60 bg-sky-500/20 text-sky-100 shadow-[0_0_12px_rgba(56,189,248,0.2)]",
  },
  {
    id: "tough_topic",
    emoji: "🧠",
    label: "Tough Topic",
    badgeClass: "border-violet-500/35 bg-violet-500/12 text-violet-200",
    activeClass:
      "border-violet-400/60 bg-violet-500/20 text-violet-100 shadow-[0_0_12px_rgba(168,85,247,0.2)]",
  },
  {
    id: "light_review",
    emoji: "📖",
    label: "Review",
    badgeClass: "border-white/20 bg-white/[0.08] text-white/85",
    activeClass: "border-white/45 bg-white/18 text-white",
  },
  {
    id: "breakthrough",
    emoji: "💡",
    label: "Breakthrough",
    badgeClass: "border-amber-500/35 bg-amber-500/12 text-amber-200",
    activeClass:
      "border-amber-400/60 bg-amber-500/20 text-amber-100 shadow-[0_0_12px_rgba(245,158,11,0.2)]",
  },
  {
    id: "low_energy",
    emoji: "😴",
    label: "Low Energy",
    badgeClass: "border-rose-500/35 bg-rose-500/12 text-rose-200",
    activeClass:
      "border-rose-400/60 bg-rose-500/20 text-rose-100 shadow-[0_0_12px_rgba(244,63,94,0.2)]",
  },
];

const TAG_MAP = new Map<SessionReflectionTagId, SessionReflectionTagMeta>(
  SESSION_REFLECTION_TAGS.map((tag) => [tag.id, tag])
);

const TAG_TOKEN_REGEX = /\[tag:([a-z_]+)\]/g;
const PAUSE_TOKEN_REGEX = /\[pauses:(\d+)\]/g;
const LOC_TOKEN_REGEX = /\[loc:(home|coffee|library)\]/g;

export type StudyLocationId = "home" | "coffee" | "library";

export type StudyLocationMeta = {
  id: StudyLocationId;
  emoji: string;
  label: string;
  glowHex: string;
  glowRgb: string;
  badgeClass: string;
  activeClass: string;
};

export const STUDY_LOCATIONS: StudyLocationMeta[] = [
  {
    id: "home",
    emoji: "🏠",
    label: "Home",
    glowHex: "#38bdf8",
    glowRgb: "56, 189, 248",
    badgeClass: "border-sky-500/35 bg-sky-500/12 text-sky-200",
    activeClass:
      "border-sky-400/75 bg-sky-500/20 text-sky-100 shadow-[0_0_16px_rgba(56,189,248,0.3)]",
  },
  {
    id: "coffee",
    emoji: "☕",
    label: "Coffee",
    glowHex: "#fb923c",
    glowRgb: "251, 146, 60",
    badgeClass: "border-orange-500/35 bg-orange-500/12 text-orange-200",
    activeClass:
      "border-orange-400/75 bg-orange-500/20 text-orange-100 shadow-[0_0_16px_rgba(251,146,60,0.3)]",
  },
  {
    id: "library",
    emoji: "📚",
    label: "Library",
    glowHex: "#a855f7",
    glowRgb: "168, 85, 247",
    badgeClass: "border-violet-500/35 bg-violet-500/12 text-violet-200",
    activeClass:
      "border-violet-400/75 bg-violet-500/20 text-violet-100 shadow-[0_0_16px_rgba(168,85,247,0.3)]",
  },
];

export const DEFAULT_STUDY_GLOW = {
  hex: "#10b981",
  rgb: "16, 185, 129",
} as const;

const LOCATION_MAP = new Map<StudyLocationId, StudyLocationMeta>(
  STUDY_LOCATIONS.map((loc) => [loc.id, loc])
);

export function getStudyLocationMeta(
  id: StudyLocationId | null | undefined
): StudyLocationMeta | undefined {
  if (!id) return undefined;
  return LOCATION_MAP.get(id);
}

export type ExamStudyDayGlow = {
  totalSeconds: number;
  sessionCount: number;
  dominantLocation: StudyLocationId | null;
  locations: StudyLocationId[];
  secondsByLocation: Partial<Record<StudyLocationId, number>>;
};

function normalizeSubjectKeyForGlow(
  subject: string | null | undefined
): string {
  if (!subject || typeof subject !== "string") return "";
  return subject
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export type PauseAverageStats = {
  trackedSessions: number;
  totalPauses: number;
  avgPausesPerSession: number;
  zeroPauseSessions: number;
  zeroPausePercent: number;
};

export function getReflectionTagMeta(
  id: SessionReflectionTagId
): SessionReflectionTagMeta | undefined {
  return TAG_MAP.get(id);
}

export function parseSessionNoteAndTags(
  rawNote: string | null | undefined
): {
  tags: SessionReflectionTagId[];
  cleanNote: string;
  pauseCount: number | null;
  location: StudyLocationId | null;
} {
  if (!rawNote) {
    return { tags: [], cleanNote: "", pauseCount: null, location: null };
  }

  const seen = new Set<SessionReflectionTagId>();
  const tags: SessionReflectionTagId[] = [];
  let pauseCount: number | null = null;
  let location: StudyLocationId | null = null;

  const cleanNote = rawNote
    .replace(TAG_TOKEN_REGEX, (_match, rawId: string) => {
      const id = rawId as SessionReflectionTagId;
      if (TAG_MAP.has(id) && !seen.has(id)) {
        seen.add(id);
        tags.push(id);
      }
      return "";
    })
    .replace(PAUSE_TOKEN_REGEX, (_match, rawCount: string) => {
      const parsed = Number.parseInt(rawCount, 10);
      if (Number.isFinite(parsed) && parsed >= 0) {
        pauseCount = Math.min(999, parsed);
      }
      return "";
    })
    .replace(LOC_TOKEN_REGEX, (_match, rawLoc: string) => {
      const locId = rawLoc as StudyLocationId;
      if (LOCATION_MAP.has(locId)) {
        location = locId;
      }
      return "";
    })
    .replace(/\s+/g, " ")
    .trim();

  return { tags, cleanNote, pauseCount, location };
}

export function encodeSessionNoteWithTags(
  cleanNote: string | null | undefined,
  tags: SessionReflectionTagId[],
  pauseCount?: number | null,
  location?: StudyLocationId | null
): string | null {
  const uniqueTags: SessionReflectionTagId[] = [];
  const seen = new Set<SessionReflectionTagId>();
  for (const tag of tags) {
    if (TAG_MAP.has(tag) && !seen.has(tag)) {
      seen.add(tag);
      uniqueTags.push(tag);
    }
  }

  const tokens: string[] = [];
  if (
    typeof pauseCount === "number" &&
    Number.isFinite(pauseCount) &&
    pauseCount >= 0
  ) {
    tokens.push(`[pauses:${Math.min(999, Math.floor(pauseCount))}]`);
  }
  if (location && LOCATION_MAP.has(location)) {
    tokens.push(`[loc:${location}]`);
  }
  for (const id of uniqueTags) {
    tokens.push(`[tag:${id}]`);
  }

  const prefix = tokens.join(" ");
  const trimmedNote = (cleanNote ?? "").trim();
  const combined =
    prefix && trimmedNote
      ? `${prefix} ${trimmedNote}`
      : prefix || trimmedNote;

  if (!combined) return null;
  return combined.slice(0, 500);
}

export function buildExamStudyDayGlowMap(
  sessions: ReadonlyArray<{
    subject?: string | null;
    duration: number;
    created_at: string;
    note?: string | null;
  }>,
  targetSubject: string | null | undefined
): Record<string, ExamStudyDayGlow> {
  const targetKey = normalizeSubjectKeyForGlow(targetSubject);
  if (!targetKey) return {};

  const buckets = new Map<
    string,
    {
      totalSeconds: number;
      sessionCount: number;
      secondsByLocation: Partial<Record<StudyLocationId, number>>;
      latestMsByLocation: Partial<Record<StudyLocationId, number>>;
    }
  >();

  for (const session of sessions) {
    if (normalizeSubjectKeyForGlow(session.subject) !== targetKey) continue;
    if (!session.created_at) continue;
    const d = new Date(session.created_at);
    const ms = d.getTime();
    if (Number.isNaN(ms)) continue;

    const dateKey = toLocalDateKey(d);
    const rawDuration = Number(session.duration);
    const safeSeconds =
      Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 0;
    const { location } = parseSessionNoteAndTags(session.note);

    let bucket = buckets.get(dateKey);
    if (!bucket) {
      bucket = {
        totalSeconds: 0,
        sessionCount: 0,
        secondsByLocation: {},
        latestMsByLocation: {},
      };
      buckets.set(dateKey, bucket);
    }

    bucket.totalSeconds += safeSeconds;
    bucket.sessionCount += 1;

    if (location) {
      bucket.secondsByLocation[location] =
        (bucket.secondsByLocation[location] ?? 0) + safeSeconds;
      const prevLatest = bucket.latestMsByLocation[location] ?? -Infinity;
      if (ms > prevLatest) {
        bucket.latestMsByLocation[location] = ms;
      }
    }
  }

  const result: Record<string, ExamStudyDayGlow> = {};
  for (const [dateKey, bucket] of buckets.entries()) {
    const locationEntries = Object.entries(bucket.secondsByLocation) as Array<
      [StudyLocationId, number]
    >;
    locationEntries.sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return (
        (bucket.latestMsByLocation[b[0]] ?? 0) -
        (bucket.latestMsByLocation[a[0]] ?? 0)
      );
    });

    const locations = locationEntries.map(([loc]) => loc);
    result[dateKey] = {
      totalSeconds: bucket.totalSeconds,
      sessionCount: bucket.sessionCount,
      dominantLocation: locations[0] ?? null,
      locations,
      secondsByLocation: bucket.secondsByLocation,
    };
  }

  return result;
}

export function computePauseAverageStats(
  sessions: ReadonlyArray<{ note?: string | null }>
): PauseAverageStats | null {
  let trackedSessions = 0;
  let totalPauses = 0;
  let zeroPauseSessions = 0;

  for (const session of sessions) {
    const { pauseCount } = parseSessionNoteAndTags(session.note);
    if (pauseCount === null) continue;
    trackedSessions += 1;
    totalPauses += pauseCount;
    if (pauseCount === 0) {
      zeroPauseSessions += 1;
    }
  }

  if (trackedSessions === 0) return null;

  return {
    trackedSessions,
    totalPauses,
    avgPausesPerSession: Math.round((totalPauses / trackedSessions) * 10) / 10,
    zeroPauseSessions,
    zeroPausePercent: Math.round((zeroPauseSessions / trackedSessions) * 100),
  };
}
