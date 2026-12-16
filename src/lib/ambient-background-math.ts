export type AmbientBackgroundId =
  | "off"
  | "aurora"
  | "nebula"
  | "ocean"
  | "ember"
  | "rain";

export type ActiveAmbientBackgroundId = Exclude<AmbientBackgroundId, "off">;

export interface AmbientBackgroundPreset {
  id: ActiveAmbientBackgroundId;
  name: string;
  description: string;
  emoji: string;
  previewGradient: string;
  swatch: string;
}

export const DEFAULT_AMBIENT_BACKGROUND: ActiveAmbientBackgroundId = "aurora";

export const AMBIENT_BACKGROUNDS: AmbientBackgroundPreset[] = [
  {
    id: "aurora",
    name: "Aurora Drift",
    description: "Slow emerald & indigo northern lights",
    emoji: "🌌",
    previewGradient:
      "linear-gradient(135deg, #064e3b 0%, #0f766e 45%, #312e81 100%)",
    swatch: "#10b981",
  },
  {
    id: "nebula",
    name: "Midnight Nebula",
    description: "Deep amethyst clouds with soft starlight",
    emoji: "✨",
    previewGradient:
      "linear-gradient(135deg, #3b0764 0%, #6d28d9 48%, #1e1b4b 100%)",
    swatch: "#a855f7",
  },
  {
    id: "ocean",
    name: "Deep Ocean",
    description: "Calm abyssal waves & bioluminescence",
    emoji: "🌊",
    previewGradient:
      "linear-gradient(135deg, #082f49 0%, #0369a1 50%, #0f766e 100%)",
    swatch: "#38bdf8",
  },
  {
    id: "ember",
    name: "Warm Desk",
    description: "Cozy late-night amber glow & dust motes",
    emoji: "🕯️",
    previewGradient:
      "linear-gradient(135deg, #451a03 0%, #b45309 50%, #7c2d12 100%)",
    swatch: "#f59e0b",
  },
  {
    id: "rain",
    name: "Midnight Rain",
    description: "Cool slate mist with gentle night rainfall",
    emoji: "🌧️",
    previewGradient:
      "linear-gradient(135deg, #0f172a 0%, #1e293b 50%, #0c4a6e 100%)",
    swatch: "#64748b",
  },
];

export function isValidAmbientBackgroundId(
  value: unknown
): value is AmbientBackgroundId {
  return (
    value === "off" ||
    value === "aurora" ||
    value === "nebula" ||
    value === "ocean" ||
    value === "ember" ||
    value === "rain"
  );
}

export function isActiveAmbientBackgroundId(
  value: unknown
): value is ActiveAmbientBackgroundId {
  return (
    value === "aurora" ||
    value === "nebula" ||
    value === "ocean" ||
    value === "ember" ||
    value === "rain"
  );
}

export function resolveAmbientBackgroundId(
  raw: string | null | undefined,
  oledEnabled: boolean
): AmbientBackgroundId {
  if (oledEnabled) return "off";
  if (isValidAmbientBackgroundId(raw)) return raw;
  return DEFAULT_AMBIENT_BACKGROUND;
}
