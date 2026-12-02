import Navbar from "@/components/navbar";
import NotificationProvider from "@/components/notification-provider";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const geistSans = localFont({
  src: "./fonts/geist-latin.woff2",
  variable: "--font-geist-sans",
  weight: "100 900",
  display: "swap",
});

const geistMono = localFont({
  src: "./fonts/geist-mono-latin.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  display: "swap",
});

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://studyingtracker.com"
).replace(/\/+$/, "");

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default:
      "StudyTracker — Free Study Tracker, Pomodoro Timer & Friends Leaderboard",
    template: "%s | StudyTracker",
  },
  description:
    "The free studying tracker and focus app for students on Web and Android. Track study hours by subject, run Pomodoro timers with calm break alarms, guard distractions, count down to exams, and compete on live friend leaderboards.",
  keywords: [
    "study tracker",
    "studying tracker",
    "studyingtracker",
    "study time tracker",
    "free study tracker",
    "study timer",
    "pomodoro study timer",
    "pomodoro timer for studying",
    "50 10 pomodoro timer",
    "study with friends app",
    "study with friends leaderboard",
    "study hour tracker",
    "student productivity app",
    "exam countdown tracker",
    "study streak tracker",
    "studytracker android app",
    "suivi temps d'étude",
  ],
  applicationName: "StudyTracker",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "StudyTracker",
  },
  authors: [{ name: "StudyTracker", url: SITE_URL }],
  creator: "StudyTracker",
  publisher: "StudyTracker",
  category: "education",
  manifest: "/manifest.webmanifest",
  openGraph: {
    type: "website",
    locale: "en_US",
    url: SITE_URL,
    siteName: "StudyTracker",
    title:
      "StudyTracker — Free Study Tracker, Pomodoro Timer & Friends Leaderboard",
    description:
      "Track study hours by subject, run Pomodoro blocks with calm break alarms, review Session Rapport distraction stats, and see what your friends are studying live.",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "StudyTracker — Free Study Tracker, Pomodoro Timer & Friends Leaderboard",
      },
      {
        url: "/playstore-icon-512.png",
        width: 512,
        height: 512,
        alt: "StudyTracker App Logo",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title:
      "StudyTracker — Free Study Tracker, Pomodoro Timer & Friends Leaderboard",
    description:
      "Track study hours, focus with Pomodoro & Focus Mode, set calm break alarms, and compete on daily & weekly study leaderboards with friends.",
    images: ["/og-image.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-snippet": -1,
      "max-image-preview": "large",
      "max-video-preview": -1,
    },
  },
  verification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION }
    : undefined,
};

export const viewport: Viewport = {
  themeColor: "#09090b",
  viewportFit: "cover",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} antialiased`}
    >
      <body className="flex min-h-dvh flex-col bg-[#09090b] pb-[calc(4.5rem+env(safe-area-inset-bottom))] text-[#f4f4f5] md:pb-0">
        <NotificationProvider>
          <Navbar />
          {children}
        </NotificationProvider>
      </body>
    </html>
  );
}
