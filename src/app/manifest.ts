import type { MetadataRoute } from "next";
import { SITE_NAME } from "@/lib/site-config";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${SITE_NAME} — Study Timer, Streaks & Friends Leaderboard`,
    short_name: SITE_NAME,
    description:
      "Track study hours by subject, run Pomodoro and Focus Mode timers with calm break alarms, count down to exams, and climb friend leaderboards on Web and Android.",
    start_url: "/",
    display: "standalone",
    background_color: "#09090b",
    theme_color: "#09090b",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
      {
        src: "/apple-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
      {
        src: "/playstore-icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
