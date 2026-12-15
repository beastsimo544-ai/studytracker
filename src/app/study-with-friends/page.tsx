import type { Metadata } from "next";
import Link from "next/link";
import SiteFooter from "@/components/site-footer";
import { SITE_URL } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "Study With Friends App — Live Study Alerts, Leaderboards & Challenges",
  description:
    "Stay accountable by studying with friends on StudyTracker. Get live notifications when friends start studying with their daily & weekly hours, join study groups, and race challenges to unlock animated effects.",
  keywords: [
    "study with friends app",
    "online study group leaderboard",
    "study accountability partner app",
    "study challenges with friends",
    "live study tracker friends",
  ],
  alternates: {
    canonical: "/study-with-friends",
  },
  openGraph: {
    title: "Study With Friends App — Live Alerts, Leaderboards & Challenges",
    description:
      "See what friends are studying live, compare daily & weekly study hours, and compete in Friend & Group Challenges on Web, iPhone, and Android.",
    url: `${SITE_URL}/study-with-friends`,
    images: [{ url: "/og-image.png", width: 1200, height: 630 }],
  },
};

const FAQS = [
  {
    question: "How do live friend study notifications work?",
    answer:
      "Whenever an accepted friend starts a study timer, StudyTracker sends you a live notification showing their @username, what subject they're studying, and how many hours they've studied today and this week.",
  },
  {
    question: "Can I create a private study group for my classmates?",
    answer:
      "Yes! Create a Study Group in seconds and share a 6-character invite code or link. Groups include their own private daily/weekly leaderboard and daily champion quote banner.",
  },
  {
    question: "What are Friend & Group Challenges?",
    answer:
      "Set a target number of study hours in Race (first to finish wins) or Co-op (hit the goal together) mode. Completing a challenge permanently unlocks exclusive animated profile effects.",
  },
];

export default function StudyWithFriendsPage() {
  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      {
        "@type": "ListItem",
        position: 2,
        name: "Study With Friends",
        item: `${SITE_URL}/study-with-friends`,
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
          / <span className="text-white/75">Study With Friends</span>
        </nav>

        <section className="mt-5">
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300">
            Live Status &middot; Groups &middot; Challenges &middot; Rewards
          </span>
          <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
            Study With Friends — Live Accountability, Leaderboards &amp; Challenges
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/65 sm:text-base">
            Studying alone makes it easy to lose focus. StudyTracker turns solo
            revision into friendly accountability with live studying badges,
            weekly leaderboards, invite-only study groups, and goal challenges
            that reward your profile with custom animated effects.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/register"
              className="flex h-11 items-center justify-center rounded-xl bg-white px-6 text-sm font-semibold text-black transition hover:bg-white/90"
            >
              Join Free &amp; Add Friends
            </Link>
            <Link
              href="/download"
              className="flex h-11 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-6 text-sm font-semibold text-white transition hover:bg-white/[0.08]"
            >
              Get iPhone &amp; Android App
            </Link>
          </div>
        </section>

        <section className="mt-12 grid gap-4 sm:grid-cols-2">
          <article className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
            <h2 className="text-base font-semibold text-white">
              Live Studying Notifications
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/60 sm:text-sm">
              Know the moment a friend locks in — complete with their subject
              and how many hours they have studied today and this week.
            </p>
          </article>

          <article className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
            <h2 className="text-base font-semibold text-white">
              Daily &amp; Weekly Leaderboards
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/60 sm:text-sm">
              Compare today&apos;s hours and weekly rankings across your top
              subjects. Today&apos;s #1 leader unlocks the daily Champion Quote banner.
            </p>
          </article>

          <article className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
            <h2 className="text-base font-semibold text-white">
              Invite-Only Study Groups
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/60 sm:text-sm">
              Build a dedicated leaderboard for your exam prep squad or class
              with a single invite link.
            </p>
          </article>

          <article className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
            <h2 className="text-base font-semibold text-white">
              Friend &amp; Group Challenges
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-white/60 sm:text-sm">
              Race head-to-head or hit a shared study-hour milestone together to
              unlock 10 exclusive animated effects.
            </p>
          </article>
        </section>

        <section className="mt-12 space-y-3">
          <h2 className="text-xl font-bold tracking-tight">
            Studying With Friends FAQ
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
