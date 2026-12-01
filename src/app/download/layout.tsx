import type { Metadata } from "next";
import { SITE_URL } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "Download StudyTracker Android App & Chrome Guard Extension",
  description:
    "Download the free StudyTracker Android APK for native Pomodoro & calm break alarms, Screen Time Guard, live friend leaderboards, and Chrome extension sync.",
  alternates: {
    canonical: "/download",
  },
  openGraph: {
    title: "Download StudyTracker Android App & Chrome Extension",
    description:
      "Install StudyTracker on Android or add the Chrome Screen Time Guard extension to track focus and distractions across devices.",
    url: `${SITE_URL}/download`,
    images: [{ url: "/og-image.png", width: 1200, height: 630 }],
  },
};

export default function DownloadLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
