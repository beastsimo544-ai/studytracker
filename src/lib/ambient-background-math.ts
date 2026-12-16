export type AmbientBackgroundId =
  | "off"
  | "snow"
  | "rain"
  | "storm"
  | "wind"
  | "fireflies";

export type ActiveAmbientBackgroundId = Exclude<AmbientBackgroundId, "off">;

export interface AmbientBackgroundPreset {
  id: ActiveAmbientBackgroundId;
  name: string;
  description: string;
  emoji: string;
  previewGradient: string;
  swatch: string;
}

export const DEFAULT_AMBIENT_BACKGROUND: ActiveAmbientBackgroundId = "snow";

export const AMBIENT_BACKGROUNDS: AmbientBackgroundPreset[] = [
  {
    id: "snow",
    name: "Winter Snow",
    description: "Soft falling snowflakes under moonlight",
    emoji: "❄️",
    previewGradient:
      "linear-gradient(135deg, #0b162c 0%, #1d3557 52%, #0a101d 100%)",
    swatch: "#bae6fd",
  },
  {
    id: "rain",
    name: "Night Rain",
    description: "Gentle slanted rainfall & soft ripples",
    emoji: "🌧️",
    previewGradient:
      "linear-gradient(135deg, #09131f 0%, #1e3a5f 50%, #0f172a 100%)",
    swatch: "#60a5fa",
  },
  {
    id: "storm",
    name: "Lightning Storm",
    description: "Distant thunderclouds, rain & soft lightning",
    emoji: "⚡",
    previewGradient:
      "linear-gradient(135deg, #120d26 0%, #312e81 52%, #090b16 100%)",
    swatch: "#a78bfa",
  },
  {
    id: "wind",
    name: "Night Breeze",
    description: "Flowing wind currents & drifting leaves",
    emoji: "🍃",
    previewGradient:
      "linear-gradient(135deg, #051b1b 0%, #0f4c4c 50%, #071318 100%)",
    swatch: "#5eead4",
  },
  {
    id: "fireflies",
    name: "Forest Fireflies",
    description: "Warm glowing fireflies in a misty woods",
    emoji: "✨",
    previewGradient:
      "linear-gradient(135deg, #08140e 0%, #1e3a1e 48%, #422006 100%)",
    swatch: "#fde047",
  },
];

const LEGACY_PRESET_MAP: Record<string, ActiveAmbientBackgroundId> = {
  aurora: "snow",
  ocean: "wind",
  nebula: "storm",
  ember: "fireflies",
};

export function isValidAmbientBackgroundId(
  value: unknown
): value is AmbientBackgroundId {
  return (
    value === "off" ||
    value === "snow" ||
    value === "rain" ||
    value === "storm" ||
    value === "wind" ||
    value === "fireflies"
  );
}

export function isActiveAmbientBackgroundId(
  value: unknown
): value is ActiveAmbientBackgroundId {
  return (
    value === "snow" ||
    value === "rain" ||
    value === "storm" ||
    value === "wind" ||
    value === "fireflies"
  );
}

export function resolveAmbientBackgroundId(
  raw: string | null | undefined,
  oledEnabled: boolean
): AmbientBackgroundId {
  if (oledEnabled) return "off";
  if (isValidAmbientBackgroundId(raw)) return raw;
  if (typeof raw === "string" && raw in LEGACY_PRESET_MAP) {
    return LEGACY_PRESET_MAP[raw];
  }
  return DEFAULT_AMBIENT_BACKGROUND;
}
