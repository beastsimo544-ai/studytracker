import type { Metadata } from "next";
import Link from "next/link";
import MobileAppEntry from "@/components/mobile-app-entry";
import PricingPlans from "@/components/pricing-plans";
import SiteFooter from "@/components/site-footer";
import { PRICING, SITE_URL } from "@/lib/site-config";

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
};

const FAQS = [
  {
    question: "Is StudyTracker free to use?",
    answer: `Yes! StudyTracker's Free plan lets you track study time, run Pomodoro and Focus Mode timers, set calm break alarms, build daily streaks, and join friend leaderboards at no cost — plus every new account includes a 1-month free StudyTracker Pro trial with no credit card required. You can later upgrade to StudyTracker Pro (${PRICING.pro.monthlyPriceLabel}/month or ${PRICING.pro.yearlyPriceLabel}/year) for unlimited subjects, advanced analytics, Screen Time Guard, and custom profile effects.`,
  },
  {
    question: "Does StudyTracker include a Pomodoro timer and break alarms?",
    answer:
      "Yes. Switch between an open-ended Stopwatch, customizable Pomodoro focus/break blocks (25/5, 50/10, or custom), and a pure black full-screen Focus Mode. After finishing a session, you get an instant Session Rapport and can start a calm break alarm that reminds you on Web, iPhone/iPad (Home Screen app), and Android.",
  },
  {
    question: "Can I track study hours and compete with friends?",
    answer:
      "Yes! Pick a unique @username, add friends, receive live notifications showing who started studying and their daily & weekly hours, join study groups with invite codes, and compete in Friend & Group Challenges to unlock animated profile effects.",
  },
  {
    question: "How does Screen Time Guard and Session Rapport work?",
    answer:
      "When paired with the Chrome extension or Android APK, StudyTracker measures distracting vs. study time only while your timer is active, showing your focus purity score and daily goal progress right inside your post-session Session Rapport.",
  },
  {
    question: "How do billing, taxes, and refunds work?",
    answer:
      "Payments, invoices, and applicable VAT/sales taxes are securely handled by Paddle.com as our Merchant of Record. You can cancel anytime, and all Pro purchases are backed by our 14-day money-back Refund Policy.",
  },
  {
    question: "Can I export my study history to Excel or Google Sheets?",
    answer:
      "Yes. Export your study sessions, subjects, durations, and notes to a clean UTF-8 CSV file anytime from History or Settings across Web, iPhone, and Android.",
  },
];

export default function Home() {
  const websiteSchema = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "StudyTracker",
    alternateName: ["StudyingTracker", "Study Tracker", "Studying Tracker"],
    url: SITE_URL,
  };

  const organizationSchema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "StudyTracker",
    url: SITE_URL,
    logo: `${SITE_URL}/playstore-icon-512.png`,
  };

  const softwareSchema = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "StudyTracker",
    applicationCategory: "EducationalApplication",
    operatingSystem: "Web, iOS, Android",
    url: SITE_URL,
    downloadUrl: `${SITE_URL}/StudyTracker.apk`,
    screenshot: `${SITE_URL}/og-image.png`,
    description:
      "Free studying tracker and Pomodoro study timer with post-session Session Rapport, calm break alarms, color-coded subjects, daily study streaks, exam countdowns, screen-time guard, CSV export, and live friends leaderboards.",
    featureList: [
      "Stopwatch, Pomodoro (25/5, 50/10, custom) & full-screen Focus Mode",
      "Post-session Session Rapport with focus purity & distraction breakdown",
      "Calm ambient break alarm reminders across Web, iPhone & Android",
      "Color-coded subjects, daily study streaks & exam countdowns",
      "Live friend studying alerts, groups & challenges",
      "Screen Time Guard (Chrome extension + Android app sync) & CSV export",
    ],
    offers: [
      {
        "@type": "Offer",
        name: "Free",
        price: "0",
        priceCurrency: "USD",
      },
      {
        "@type": "Offer",
        name: "StudyTracker Pro",
        price: PRICING.pro.monthlyPrice.toFixed(2),
        priceCurrency: "USD",
      },
    ],
  };

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };

  return (
    <MobileAppEntry
      webFallback={
        <div className="flex flex-1 flex-col">
          <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 sm:px-6">
            <script
              type="application/ld+json"
              dangerouslySetInnerHTML={{
                __html: JSON.stringify([
                  websiteSchema,
                  organizationSchema,
                  softwareSchema,
                  faqSchema,
                ]),
              }}
            />

            {/* HERO SECTION */}
            <section className="flex flex-col items-center justify-center py-12 text-center sm:py-20">
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold tracking-wide text-emerald-300">
                Free Studying Tracker &middot; Web, iPhone &amp; Android
              </span>

              <h1 className="mt-4 max-w-2xl text-3xl font-bold tracking-tight sm:text-5xl sm:leading-[1.12]">
                Study Tracker Built for Deep Focus &amp; Consistency
              </h1>

              <p className="mt-4 max-w-xl text-sm leading-relaxed text-white/60 sm:text-base">
                Track study hours by subject, stay focused with Pomodoro &amp;
                Zen timers, review your post-session focus rapport with calm
                break alarms, and compete on live leaderboards with friends —
                synced offline &amp; online across your phone and laptop.
              </p>

              <div className="mt-7 flex w-full max-w-xs flex-col items-center justify-center gap-2.5 sm:w-auto sm:max-w-none sm:flex-row sm:gap-3">
                <Link
                  href="/timer"
                  className="flex h-11 w-full items-center justify-center rounded-xl bg-white px-6 text-sm font-semibold text-black transition hover:bg-white/90 sm:w-auto"
                >
                  Start Studying Free
                </Link>

                <Link
                  href="/download"
                  className="flex h-11 w-full items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-6 text-sm font-semibold text-white transition hover:bg-white/[0.08] sm:w-auto"
                >
                  iPhone &amp; Android App
                </Link>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs sm:text-sm">
                <Link
                  href="/register"
                  className="font-medium text-amber-300 hover:text-amber-200 hover:underline"
                >
                  ✨ Includes 1-Month Free Pro Trial (No Card)
                </Link>
                <span className="text-white/25">&middot;</span>
                <Link
                  href="/pricing"
                  className="font-medium text-emerald-300 hover:text-emerald-200 hover:underline"
                >
                  See Free vs. Pro pricing &rarr;
                </Link>
              </div>
            </section>

            {/* CORE FEATURES GRID */}
            <section aria-labelledby="features-heading" className="py-8 sm:py-12">
              <div className="text-center">
                <h2
                  id="features-heading"
                  className="text-xl font-bold tracking-tight sm:text-2xl"
                >
                  Everything You Need to Track Your Study Time
                </h2>
                <p className="mt-1.5 text-xs text-white/50 sm:text-sm">
                  Simple enough for instant focus, powerful enough for an entire
                  semester.
                </p>
              </div>

              <div className="mt-7 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  {
                    icon: "⏱️",
                    title: "Stopwatch, Pomodoro & Focus Mode",
                    desc: "Open-ended timing, 25/5 or 50/10 Pomodoro blocks, full-screen Focus Mode, and calm ambient break alarms across Web, iPhone, and Android.",
                    href: "/pomodoro-timer",
                    linkLabel: "Explore Pomodoro timer",
                  },
                  {
                    icon: "🟢",
                    title: "Study With Friends & Challenges",
                    desc: "Get live notifications when friends start studying (with today & weekly totals), climb leaderboards, and race in challenges.",
                    href: "/study-with-friends",
                    linkLabel: "See friend features",
                  },
                  {
                    icon: "📈",
                    title: "Session Rapport & Purity Score",
                    desc: "Every completed session shows exact focus duration, distraction time, focus purity ring, and daily goal progress.",
                    href: "/timer",
                    linkLabel: "Launch timer",
                  },
                  {
                    icon: "🎨",
                    title: "Color-Coded Subjects & Analytics",
                    desc: "Organize courses by color and visualize progress across weekly stacked charts, monthly trends, and 24-hour heatmaps.",
                    href: "/register",
                    linkLabel: "Create free account",
                  },
                  {
                    icon: "📅",
                    title: "Exam Countdowns & Study Streaks",
                    desc: "Pin upcoming exam dates with morning reminders, keep daily study streaks alive, and attach notes to every session.",
                    href: "/exam-countdown",
                    linkLabel: "About exam tracking",
                  },
                  {
                    icon: "📊",
                    title: "Screen Time Guard & CSV Export",
                    desc: "Monitor distracting apps or websites only during active timers and export your full study log to Excel-ready CSV.",
                    href: "/download",
                    linkLabel: "Get iPhone, Android & Chrome tools",
                  },
                ].map((f) => (
                  <article
                    key={f.title}
                    className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#111113] p-5"
                  >
                    <div>
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-sm">
                          {f.icon}
                        </span>
                        <h3 className="text-sm font-semibold sm:text-base">
                          {f.title}
                        </h3>
                      </div>
                      <p className="mt-2.5 text-xs leading-relaxed text-white/60 sm:text-sm">
                        {f.desc}
                      </p>
                    </div>
                    <Link
                      href={f.href}
                      className="mt-3.5 inline-flex text-xs font-medium text-emerald-300/90 hover:text-emerald-200 hover:underline"
                    >
                      {f.linkLabel} &rarr;
                    </Link>
                  </article>
                ))}
              </div>
            </section>

            {/* HOW IT WORKS */}
            <section
              aria-labelledby="how-it-works-heading"
              className="py-8 sm:py-12"
            >
              <div className="rounded-3xl border border-white/[0.08] bg-[#111113] p-6 sm:p-8">
                <div className="text-center">
                  <h2
                    id="how-it-works-heading"
                    className="text-xl font-bold tracking-tight sm:text-2xl"
                  >
                    How StudyTracker Works in 3 Steps
                  </h2>
                  <p className="mt-1.5 text-xs text-white/55 sm:text-sm">
                    Built to remove friction from sitting down and locking in.
                  </p>
                </div>

                <div className="mt-7 grid gap-4 md:grid-cols-3">
                  {[
                    {
                      step: "01",
                      title: "Choose a subject & lock in",
                      body: "Start a Stopwatch, 25/5, or 50/10 Pomodoro block on Web or Android. Your friends see you studying live.",
                    },
                    {
                      step: "02",
                      title: "Get your Session Rapport",
                      body: "Finish to see studied time, distraction minutes, daily goal percentage, and optionally start a calm break alarm.",
                    },
                    {
                      step: "03",
                      title: "Build streaks & climb leaderboards",
                      body: "Keep your daily study streak alive, count down to exams, and race friends or groups in study challenges.",
                    },
                  ].map((item) => (
                    <div
                      key={item.step}
                      className="rounded-2xl border border-white/[0.06] bg-[#09090b] p-4 sm:p-5"
                    >
                      <span className="font-mono text-xs font-bold text-emerald-300">
                        STEP {item.step}
                      </span>
                      <h3 className="mt-1.5 text-sm font-semibold text-white sm:text-base">
                        {item.title}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-white/60 sm:text-sm">
                        {item.body}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* PRICING SECTION */}
            <section
              id="pricing"
              aria-labelledby="pricing-heading"
              className="py-8 sm:py-12"
            >
              <div className="text-center">
                <h2
                  id="pricing-heading"
                  className="text-xl font-bold tracking-tight sm:text-2xl"
                >
                  Simple Pricing for Every Student
                </h2>
                <p className="mt-1.5 text-xs text-white/50 sm:text-sm">
                  Start free forever, or unlock unlimited subjects, analytics,
                  and Screen Time Guard with StudyTracker Pro.
                </p>
              </div>

              <div className="mt-6">
                <PricingPlans compact />
              </div>

              <div className="mt-4 text-center">
                <Link
                  href="/pricing"
                  className="text-xs font-medium text-white/65 hover:text-white hover:underline"
                >
                  Full pricing details &amp; billing FAQ &rarr;
                </Link>
              </div>
            </section>

            {/* FAQ SECTION */}
            <section
              aria-labelledby="faq-heading"
              className="mx-auto w-full max-w-3xl py-8 sm:py-12"
            >
              <h2
                id="faq-heading"
                className="text-center text-xl font-bold tracking-tight sm:text-2xl"
              >
                Frequently Asked Questions
              </h2>

              <div className="mt-6 space-y-3">
                {FAQS.map((faq) => (
                  <div
                    key={faq.question}
                    className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5"
                  >
                    <h3 className="text-sm font-semibold sm:text-base">
                      {faq.question}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-white/60 sm:text-sm">
                      {faq.answer}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </main>

          <SiteFooter />
        </div>
      }
    />
  );
}
