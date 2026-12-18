export type StudyFieldId =
  | "medicine"
  | "computer_science"
  | "engineering"
  | "biology"
  | "math_physics"
  | "economics"
  | "law"
  | "languages"
  | "high_school"
  | "other";

export type StudyFieldMeta = {
  id: StudyFieldId;
  label: string;
  shortLabel: string;
  emoji: string;
  badgeClass: string;
};

export const STUDY_FIELDS: readonly StudyFieldMeta[] = [
  {
    id: "medicine",
    label: "Medicine & Health",
    shortLabel: "Medicine",
    emoji: "🩺",
    badgeClass: "border-rose-500/30 bg-rose-500/12 text-rose-200",
  },
  {
    id: "computer_science",
    label: "Computer Science & AI",
    shortLabel: "CS & AI",
    emoji: "💻",
    badgeClass: "border-emerald-500/30 bg-emerald-500/12 text-emerald-200",
  },
  {
    id: "engineering",
    label: "Engineering",
    shortLabel: "Engineering",
    emoji: "⚙️",
    badgeClass: "border-sky-500/30 bg-sky-500/12 text-sky-200",
  },
  {
    id: "biology",
    label: "Biology & Life Sciences",
    shortLabel: "Biology",
    emoji: "🧬",
    badgeClass: "border-teal-500/30 bg-teal-500/12 text-teal-200",
  },
  {
    id: "math_physics",
    label: "Math & Physics",
    shortLabel: "Math & Physics",
    emoji: "📐",
    badgeClass: "border-violet-500/30 bg-violet-500/12 text-violet-200",
  },
  {
    id: "economics",
    label: "Economics & Business",
    shortLabel: "Business",
    emoji: "📈",
    badgeClass: "border-amber-500/30 bg-amber-500/12 text-amber-200",
  },
  {
    id: "law",
    label: "Law & Political Science",
    shortLabel: "Law",
    emoji: "⚖️",
    badgeClass: "border-orange-500/30 bg-orange-500/12 text-orange-200",
  },
  {
    id: "languages",
    label: "Languages & Humanities",
    shortLabel: "Humanities",
    emoji: "📚",
    badgeClass: "border-fuchsia-500/30 bg-fuchsia-500/12 text-fuchsia-200",
  },
  {
    id: "high_school",
    label: "High School / Bac",
    shortLabel: "High School",
    emoji: "🎓",
    badgeClass: "border-cyan-500/30 bg-cyan-500/12 text-cyan-200",
  },
  {
    id: "other",
    label: "Other / General",
    shortLabel: "General",
    emoji: "✨",
    badgeClass: "border-white/15 bg-white/[0.06] text-white/80",
  },
] as const;

const STUDY_FIELD_BY_ID = new Map<StudyFieldId, StudyFieldMeta>(
  STUDY_FIELDS.map((field) => [field.id, field])
);

export function normalizeStudyField(raw: unknown): StudyFieldId | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!cleaned) return null;
  if (STUDY_FIELD_BY_ID.has(cleaned as StudyFieldId)) {
    return cleaned as StudyFieldId;
  }
  return null;
}

export function getStudyFieldMeta(raw: unknown): StudyFieldMeta | null {
  const id = normalizeStudyField(raw);
  return id ? (STUDY_FIELD_BY_ID.get(id) ?? null) : null;
}

export function formatCourseLabel(
  fieldRaw: unknown,
  majorRaw?: string | null
): string {
  const meta = getStudyFieldMeta(fieldRaw);
  const major =
    typeof majorRaw === "string"
      ? majorRaw.replace(/\s+/g, " ").trim().slice(0, 60)
      : "";
  if (meta && major) {
    return `${meta.shortLabel} · ${major}`;
  }
  if (meta) return meta.label;
  return major;
}

export type ResourcePlatform =
  | "notion"
  | "google_drive"
  | "github"
  | "onedrive"
  | "dropbox"
  | "youtube"
  | "pdf"
  | "web";

function isPrivateOrLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }
  if (/^10\./.test(host) || /^192\.168\./.test(host)) {
    return true;
  }
  const match172 = host.match(/^172\.(\d{1,3})\./);
  if (match172) {
    const second = Number(match172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function detectPlatform(hostname: string, pathname: string): ResourcePlatform {
  const host = hostname.toLowerCase();
  const path = pathname.toLowerCase();

  if (
    host === "notion.so" ||
    host.endsWith(".notion.so") ||
    host === "notion.site" ||
    host.endsWith(".notion.site")
  ) {
    return "notion";
  }
  if (
    host === "drive.google.com" ||
    host === "docs.google.com" ||
    host.endsWith(".drive.google.com") ||
    host.endsWith(".docs.google.com")
  ) {
    return "google_drive";
  }
  if (
    host === "github.com" ||
    host.endsWith(".github.com") ||
    host === "gist.github.com"
  ) {
    return "github";
  }
  if (
    host === "onedrive.live.com" ||
    host === "1drv.ms" ||
    host.endsWith(".sharepoint.com")
  ) {
    return "onedrive";
  }
  if (host === "dropbox.com" || host.endsWith(".dropbox.com")) {
    return "dropbox";
  }
  if (
    host === "youtube.com" ||
    host.endsWith(".youtube.com") ||
    host === "youtu.be"
  ) {
    return "youtube";
  }
  if (path.endsWith(".pdf")) {
    return "pdf";
  }
  return "web";
}

export function validateAndNormalizeResourceUrl(raw: string):
  | {
      ok: true;
      url: string;
      platform: ResourcePlatform;
      hostname: string;
      isTrustedHost: boolean;
    }
  | { ok: false; error: string } {
  const trimmed = String(raw || "").trim();
  if (!trimmed) {
    return { ok: false, error: "Please enter a Notion or resource link." };
  }

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("file:")
  ) {
    return { ok: false, error: "Unsafe link protocol is not allowed." };
  }
  if (lower.startsWith("http://")) {
    return { ok: false, error: "Links must start with https://." };
  }

  const withScheme = lower.startsWith("https://")
    ? trimmed
    : `https://${trimmed}`;

  if (withScheme.length > 500) {
    return {
      ok: false,
      error: "Link is too long (maximum 500 characters).",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    return { ok: false, error: "Enter a valid website link (https://...)." };
  }

  if (parsed.protocol !== "https:" || !parsed.hostname) {
    return { ok: false, error: "Links must use https://." };
  }

  const cleanHost = parsed.hostname.replace(/^www\./i, "").toLowerCase();
  if (!cleanHost.includes(".") || isPrivateOrLocalHostname(cleanHost)) {
    return {
      ok: false,
      error: "Enter a public website link (local or private hosts are blocked).",
    };
  }

  const platform = detectPlatform(cleanHost, parsed.pathname);
  const isTrustedHost =
    platform === "notion" ||
    platform === "google_drive" ||
    platform === "github" ||
    platform === "onedrive" ||
    platform === "dropbox" ||
    platform === "youtube";

  return {
    ok: true,
    url: parsed.toString(),
    platform,
    hostname: cleanHost,
    isTrustedHost,
  };
}

export function getResourcePlatformMeta(platform: ResourcePlatform): {
  label: string;
  emoji: string;
  badgeClass: string;
} {
  switch (platform) {
    case "notion":
      return {
        label: "Notion",
        emoji: "📓",
        badgeClass: "border-white/20 bg-white/[0.08] text-white",
      };
    case "google_drive":
      return {
        label: "Google Drive",
        emoji: "📁",
        badgeClass: "border-emerald-500/35 bg-emerald-500/12 text-emerald-200",
      };
    case "github":
      return {
        label: "GitHub",
        emoji: "🐙",
        badgeClass: "border-slate-400/35 bg-slate-500/15 text-slate-200",
      };
    case "onedrive":
      return {
        label: "OneDrive",
        emoji: "☁️",
        badgeClass: "border-sky-500/35 bg-sky-500/12 text-sky-200",
      };
    case "dropbox":
      return {
        label: "Dropbox",
        emoji: "📦",
        badgeClass: "border-blue-500/35 bg-blue-500/12 text-blue-200",
      };
    case "youtube":
      return {
        label: "YouTube",
        emoji: "▶️",
        badgeClass: "border-rose-500/35 bg-rose-500/12 text-rose-200",
      };
    case "pdf":
      return {
        label: "PDF",
        emoji: "📄",
        badgeClass: "border-amber-500/35 bg-amber-500/12 text-amber-200",
      };
    default:
      return {
        label: "Link",
        emoji: "🔗",
        badgeClass: "border-white/15 bg-white/[0.06] text-white/80",
      };
  }
}
