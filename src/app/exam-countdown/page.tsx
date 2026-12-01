import type { Metadata } from "next";
import Link from "next/link";
import SiteFooter from "@/components/site-footer";
import { SITE_URL } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "Exam Countdown & Subject Study Hour Tracker",
  description:
    "Pin upcoming exam dates, track study hours by color-coded subject, maintain daily study streaks, and export Excel-ready CSV logs with StudyTracker.",
  keywords: [
    "exam countdown tracker",
    "track study hours by subject",
    "student study planner",
    "study streak tracker",
    "export study hours csv",
  ],
  alternates: {
    canonical: "/exam-countdown",
  },
  openGraph: {
    title: "Exam Countdown & Subject Study Hour Tracker | StudyTracker",
    description:
      "Count down to exams, balance hours across every subject, protect daily streaks, and analyze weekly & 24-hour study charts.",
    url: `${SITE_URL}/exam-countdown`,
    images: [{ url: "/og-image.png", width: 1200, height: 630 }],
  },
};

const FAQS = [
  {
    question: "How do exam countdowns and reminders work?",
    answer:
      "Add any exam date and subject directly on your Dashboard. StudyTracker shows exact days left and sends automatic notifications the day before and the morning of your exam.",
  },
  {
    question: "Can I see how many hours I spent on each subject?",
    answer:
      "Yes! Assign custom colors to every subject and track breakdowns across daily totals, weekly stacked bar charts, monthly trend lines, and a yearly study heatmap.",
  },
  {
    question: "Can I log past offline study sessions too?",
    answer:
      "Yes. Use the History page to manually log book or library hours with date, duration, subject, and session notes anytime.",
  },
];

export default function ExamCountdownPage() {
  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      {
        "@type": "ListItem",
        position: 2,
        name: "Exam Countdown & Subjects",
        item: `${SITE_URL}/exam-countdown`,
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
          / <span className="text-white/75">Exam Countdown &amp; Subjects</span>
        </nav>

        <section className="mt-5">
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300">
            Exam Reminders &middot; Subject Analytics &middot; CSV Export
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
            Exam Countdown &amp; Color-Coded Study Hour Tracker
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/65 sm:text-base">
            Stop guessing which class needs more hours before finals. Pin every
            exam date on your Dashboard, color-code your courses, protect your
            daily study streak, and visualize when and how much you study across
            the entire semester.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/register"
              className="flex h-11 items-center justify-center rounded-xl bg-white px-6 text-sm font-semibold text-black transition hover:bg-white/90"
            >
              Start Tracking Free
            </Link>
            <Link
              href="/timer"
              className="flex h-11 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-6 text-sm font-semibold text-white transition hover:bg-white/[0.08]"
            >
              Try Study Timer
            </Link>
          </div>
        </section>

        <section className="mt-12 grid gap-4 sm:grid-cols-2">
          <article className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
            <h2 className="text-base font-semibold text-white">
              Smart Exam Countdowns
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/60 sm:text-sm">
              Keep every midterm and final pinned with automatic day-before and
              morning-of alerts on your Android phone and Dashboard bell.
            </p>
          </article>

          <article className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
            <h2 className="text-base font-semibold text-white">
              Streak &amp; Daily Goal Rings
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/60 sm:text-sm">
              Set a custom daily target (5m to 24h) and rely on evening
              streak-saver alerts so you never accidentally break momentum.
            </p>
          </article>

          <article className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
            <h2 className="text-base font-semibold text-white">
              Heatmaps, Trends &amp; 24-Hour Charts
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/60 sm:text-sm">
              Spot your highest-focus hours of the day, weekly balance across
              subjects, and long-term monthly consistency at a glance.
            </p>
          </article>

          <article className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
            <h2 className="text-base font-semibold text-white">
              Clean Excel-Ready CSV Export
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/60 sm:text-sm">
              Export every logged study session, subject, duration, and note to
              UTF-8 CSV anytime for spreadsheet analysis or sharing.
            </p>
          </article>
        </section>

        <section className="mt-12 space-y-3">
          <h2 className="text-xl font-bold tracking-tight">
            Exam Countdown &amp; Subject Tracking FAQ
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
