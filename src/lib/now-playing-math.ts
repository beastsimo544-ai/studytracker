export type NowPlayingSource = "spotify" | "youtube_music" | "soundcloud";

export type NowPlayingData = {
  title: string;
  artist: string;
  source: NowPlayingSource;
  updated_at: string;
};

export const NOW_PLAYING_STALE_MS = 5 * 60 * 1000;

export function normalizeNowPlayingSource(
  raw: unknown
): NowPlayingSource | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (cleaned === "spotify" || cleaned.includes("spotify")) return "spotify";
  if (
    cleaned === "youtube_music" ||
    cleaned === "youtubemusic" ||
    cleaned.includes("youtube_music")
  ) {
    return "youtube_music";
  }
  if (cleaned === "soundcloud" || cleaned.includes("soundcloud")) {
    return "soundcloud";
  }
  return null;
}

export function parseNowPlaying(raw: unknown): NowPlayingData | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const title =
    typeof record.title === "string" ? record.title.trim().slice(0, 160) : "";
  const artist =
    typeof record.artist === "string" ? record.artist.trim().slice(0, 160) : "";
  const source = normalizeNowPlayingSource(record.source);
  const updatedAt =
    typeof record.updated_at === "string" ? record.updated_at.trim() : "";

  if (!title || !source || !updatedAt) return null;
  const parsedMs = Date.parse(updatedAt);
  if (!Number.isFinite(parsedMs)) return null;

  return {
    title,
    artist,
    source,
    updated_at: updatedAt,
  };
}

export function isNowPlayingFresh(
  data: NowPlayingData,
  nowMs = Date.now(),
  maxAgeMs = NOW_PLAYING_STALE_MS
): boolean {
  const updatedMs = Date.parse(data.updated_at);
  if (!Number.isFinite(updatedMs)) return false;
  return nowMs - updatedMs <= maxAgeMs && updatedMs <= nowMs + 60_000;
}

export function resolveVisibleNowPlaying(
  raw: unknown,
  shareListening: boolean | null | undefined = true,
  nowMs = Date.now()
): NowPlayingData | null {
  if (shareListening === false) return null;
  const parsed = parseNowPlaying(raw);
  if (!parsed) return null;
  return isNowPlayingFresh(parsed, nowMs) ? parsed : null;
}

export function formatNowPlayingDisplay(data: NowPlayingData): string {
  return data.artist ? `${data.title} - ${data.artist}` : data.title;
}

export function getNowPlayingSourceMeta(source: NowPlayingSource): {
  label: string;
  shortLabel: string;
  accentColor: string;
  badgeClass: string;
} {
  switch (source) {
    case "spotify":
      return {
        label: "Spotify",
        shortLabel: "Spotify",
        accentColor: "#1DB954",
        badgeClass:
          "border-[#1DB954]/35 bg-[#1DB954]/14 text-[#4ade80]",
      };
    case "youtube_music":
      return {
        label: "YouTube Music",
        shortLabel: "YT Music",
        accentColor: "#FF0033",
        badgeClass:
          "border-rose-500/35 bg-rose-500/14 text-rose-300",
      };
    case "soundcloud":
      return {
        label: "SoundCloud",
        shortLabel: "SoundCloud",
        accentColor: "#FF5500",
        badgeClass:
          "border-orange-500/35 bg-orange-500/14 text-orange-300",
      };
  }
}
