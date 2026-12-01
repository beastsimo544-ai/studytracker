import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "Online Study Timer & Pomodoro Clock",
  description:
    "Free distraction-free study stopwatch and Pomodoro timer (25/5, 50/10, or custom). Track study hours by subject with Focus Mode, Session Rapport, calm break alarms & notes.",
  alternates: {
    canonical: "/timer",
  },
  openGraph: {
    title: "Online Study Timer & Pomodoro Clock | StudyTracker",
    description:
      "Free Pomodoro & Stopwatch study timer with full-screen Focus Mode, post-session focus rapport, and calm break alarms.",
    url: `${SITE_URL}/timer`,
    images: [{ url: "/og-image.png", width: 1200, height: 630 }],
  },
};

export default function TimerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
