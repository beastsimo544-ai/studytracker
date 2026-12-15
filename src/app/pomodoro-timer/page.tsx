import type { Metadata } from "next";
import Link from "next/link";
import SiteFooter from "@/components/site-footer";
import { SITE_URL } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "Free Pomodoro Study Timer Online — 25/5, 50/10 & Calm Break Alarms",
  description:
    "Stay locked in with StudyTracker's free Pomodoro study timer. Switch between 25/5, 50/10, custom focus blocks, full-screen Focus Mode, Session Rapport analytics, and calm break alarms on Web, iPhone & Android.",
  keywords: [
    "pomodoro timer for studying",
    "pomodoro study timer online",
    "50 10 pomodoro timer",
    "25 5 pomodoro timer",
    "study timer with break alarm",
    "focus timer for students",
  ],
  alternates: {
    canonical: "/pomodoro-timer",
  },
  openGraph: {
    title: "Free Pomodoro Study Timer Online — 25/5, 50/10 & Calm Break Alarms",
    description:
      "Customizable Pomodoro focus blocks, full-screen Focus Mode, post-session distraction rapport, and calm break alarms across Web, iPhone & Android.",
    url: `${SITE_URL}/pomodoro-timer`,
    images: [{ url: "/og-image.png", width: 1200, height: 630 }],
  },
};

const FAQS = [
  {
    question: "Should I use 25/5 or 50/10 Pomodoro intervals for studying?",
    answer:
      "25/5 works best when starting difficult subjects or beating procrastination, while 50/10 gives you deeper flow for problem sets, coding, and exam past papers. StudyTracker lets you switch presets or customize any interval.",
  },
  {
    question: "How do StudyTracker's calm break alarms work?",
    answer:
      "After each study session finishes, your Session Rapport asks if you're taking a break and lets you set hours & minutes. A gentle ambient melody and phone notification remind you when it's time to return across Web, iPhone, and Android.",
  },
  {
    question: "Does the Pomodoro timer save my hours automatically?",
    answer:
      "Yes. Completed focus blocks log directly to your subject totals, daily goal ring, streak counter, and Excel-ready CSV history.",
  },
];

export default function PomodoroTimerGuidePage() {
  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      {
        "@type": "ListItem",
        position: 2,
        name: "Pomodoro Study Timer",
        item: `${SITE_URL}/pomodoro-timer`,
      },
    ],
  };

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map((f) => ({
      "@type": "Question",
      name: f.question,
      acceptedAnswer: { "@type": "Answer", text: f.answer },
    })),
  };

  return (
    <div className="flex flex-1 flex-col">
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6 sm:py-16">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify([breadcrumbSchema, faqSchema]),
          }}
        />

        <nav aria-label="Breadcrumb" className="text-xs text-white/45">
          <Link href="/" className="hover:text-white">
            Home
          </Link>{" "}
          / <span className="text-white/75">Pomodoro Study Timer</span>
        </nav>

        <section className="mt-5">
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300">
            25/5 &middot; 50/10 &middot; Custom Blocks &middot; Break Alarms
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
            Free Pomodoro Study Timer With Session Rapport &amp; Calm Break Alarms
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/65 sm:text-base">
            Most Pomodoro clocks stop at a harsh beep. StudyTracker pairs a
            distraction-free Pomodoro and Stopwatch timer with a detailed
            post-session focus breakdown, optional Screen Time Guard tracking,
            and soothing break alarms across Web, iPhone, and Android.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/timer"
              className="flex h-11 items-center justify-center rounded-xl bg-white px-6 text-sm font-semibold text-black transition hover:bg-white/90"
            >
              Open Study Timer
            </Link>
            <Link
              href="/register"
              className="flex h-11 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-6 text-sm font-semibold text-white transition hover:bg-white/[0.08]"
            >
              Create Free Account
            </Link>
          </div>
        </section>

        <section className="mt-12 grid gap-4 sm:grid-cols-2">
          <article className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
            <h2 className="text-base font-semibold text-white">
              25/5 Classic Pomodoro
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/60 sm:text-sm">
              Ideal for heavy reading, flashcards, or getting started when you
              feel stuck. Short 5-minute breaks keep mental fatigue low across
              long evenings.
            </p>
          </article>

          <article className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
            <h2 className="text-base font-semibold text-white">
              50/10 Deep Work Blocks
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/60 sm:text-sm">
              Designed for math problem sets, programming, essay drafting, and
              mock exams where switching every 25 minutes breaks your momentum.
            </p>
          </article>

          <article className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
            <h2 className="text-base font-semibold text-white">
              Post-Session Focus Rapport
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/60 sm:text-sm">
              See exactly what subject you studied, how much closer you got to
              your daily target, and your focus purity score before starting a
              break.
            </p>
          </article>

          <article className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
            <h2 className="text-base font-semibold text-white">
              Calm Web &amp; Phone Break Alarms
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/60 sm:text-sm">
              Set any break length in hours and minutes right inside the report.
              Get reminded gently with calm ambient chords instead of jarring
              buzzers.
            </p>
          </article>
        </section>

        <section className="mt-12 space-y-3">
          <h2 className="text-xl font-bold tracking-tight">
            Pomodoro Study Timer FAQ
          </h2>
          {FAQS.map((f) => (
            <div
              key={f.question}
              className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5"
            >
              <h3 className="text-sm font-semibold text-white sm:text-base">
                {f.question}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-white/60 sm:text-sm">
                {f.answer}
              </p>
            </div>
          ))}
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
