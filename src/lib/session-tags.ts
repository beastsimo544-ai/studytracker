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

export function getReflectionTagMeta(
  id: SessionReflectionTagId
): SessionReflectionTagMeta | undefined {
  return TAG_MAP.get(id);
}

export function parseSessionNoteAndTags(
  rawNote: string | null | undefined
): { tags: SessionReflectionTagId[]; cleanNote: string } {
  if (!rawNote) {
    return { tags: [], cleanNote: "" };
  }

  const seen = new Set<SessionReflectionTagId>();
  const tags: SessionReflectionTagId[] = [];

  const cleanNote = rawNote
    .replace(TAG_TOKEN_REGEX, (_match, rawId: string) => {
      const id = rawId as SessionReflectionTagId;
      if (TAG_MAP.has(id) && !seen.has(id)) {
        seen.add(id);
        tags.push(id);
      }
      return "";
    })
    .replace(/\s+/g, " ")
    .trim();

  return { tags, cleanNote };
}

export function encodeSessionNoteWithTags(
  cleanNote: string | null | undefined,
  tags: SessionReflectionTagId[]
): string | null {
  const uniqueTags: SessionReflectionTagId[] = [];
  const seen = new Set<SessionReflectionTagId>();
  for (const tag of tags) {
    if (TAG_MAP.has(tag) && !seen.has(tag)) {
      seen.add(tag);
      uniqueTags.push(tag);
    }
  }

  const prefix = uniqueTags.map((id) => `[tag:${id}]`).join(" ");
  const trimmedNote = (cleanNote ?? "").trim();
  const combined =
    prefix && trimmedNote
      ? `${prefix} ${trimmedNote}`
      : prefix || trimmedNote;

  if (!combined) return null;
  return combined.slice(0, 500);
}
