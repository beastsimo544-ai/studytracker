import AmbientBackground from "@/components/ambient-background";
import AndroidBetaTesterModal from "@/components/android-beta-tester-modal";
import CloudTimerSyncBridge from "@/components/cloud-timer-sync-bridge";
import ColorModeSync from "@/components/color-mode-sync";
import FreeTrialPopupModal from "@/components/free-trial-popup-modal";
import IosInstallBanner from "@/components/ios-install-banner";
import Navbar from "@/components/navbar";
import NotificationProvider from "@/components/notification-provider";
import PwaUpdateBanner from "@/components/pwa-update-banner";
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
  icons: {
    icon: [
      { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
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
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f7f9" },
    { media: "(prefers-color-scheme: dark)", color: "#09090b" },
  ],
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
      <head>
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var d=document.documentElement;var pref=localStorage.getItem("studytracker_color_mode_v1");if(pref!=="light"&&pref!=="dark"&&pref!=="system")pref="system";var sysDark=typeof window.matchMedia==="function"?window.matchMedia("(prefers-color-scheme: dark)").matches:true;var mode=pref==="light"?"light":pref==="dark"?"dark":(sysDark?"dark":"light");d.dataset.colorMode=mode;d.dataset.colorModePref=pref;var oled=mode==="dark"&&localStorage.getItem("studytracker_oled_mode_v1")==="1";if(oled){d.dataset.oled="1";d.dataset.ambientBg="off";}else{var ab=localStorage.getItem("studytracker_ambient_bg_v1");d.dataset.ambientBg=/^(off|snow|rain|storm|wind|fireflies)$/.test(ab||"")?ab:"snow";}var t=localStorage.getItem("studytracker_pro_accent_theme_v1");var m={sky:["#38bdf8","rgba(56,189,248,0.16)","rgba(56,189,248,0.38)"],violet:["#a855f7","rgba(168,85,247,0.17)","rgba(168,85,247,0.38)"],amber:["#f59e0b","rgba(245,158,11,0.16)","rgba(245,158,11,0.38)"],rose:["#f43f5e","rgba(244,63,94,0.16)","rgba(244,63,94,0.38)"]};if(t&&m[t]){d.dataset.accentTheme=t;d.style.setProperty("--st-accent",m[t][0]);d.style.setProperty("--st-accent-glow",m[t][1]);d.style.setProperty("--st-accent-border",m[t][2]);}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="flex min-h-dvh flex-col pb-[calc(4rem+max(0.5rem,env(safe-area-inset-bottom)))] md:pb-0">
        <ColorModeSync />
        <AmbientBackground />
        <NotificationProvider>
          <Navbar />
          {children}
          <IosInstallBanner />
          <PwaUpdateBanner />
          <FreeTrialPopupModal />
          <AndroidBetaTesterModal />
          <CloudTimerSyncBridge />
        </NotificationProvider>
      </body>
    </html>
  );
}
