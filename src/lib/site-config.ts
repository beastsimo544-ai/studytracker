export const SITE_NAME = "StudyTracker";

export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://studyingtracker.com"
).replace(/\/+$/, "");

export const SUPPORT_EMAIL =
  process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "studyingtracker545@gmail.com";

export const FEEDBACK_FORM_URL = (
  process.env.NEXT_PUBLIC_FEEDBACK_FORM_URL || ""
).trim();

export const DISCORD_INVITE_URL = (
  process.env.NEXT_PUBLIC_DISCORD_INVITE_URL || ""
).trim();

export const OPERATOR_NAME =
  process.env.NEXT_PUBLIC_BUSINESS_NAME || "StudyTracker";

export const LEGAL_LAST_UPDATED = "November 28, 2026";

export const PADDLE_ENV =
  (process.env.NEXT_PUBLIC_PADDLE_ENV || "").trim() === "sandbox"
    ? "sandbox"
    : "production";

export const PADDLE_CLIENT_TOKEN = (
  process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN || ""
).trim();

export const PADDLE_PRICE_MONTHLY = (
  process.env.NEXT_PUBLIC_PADDLE_PRICE_MONTHLY || ""
).trim();

export const PADDLE_PRICE_YEARLY = (
  process.env.NEXT_PUBLIC_PADDLE_PRICE_YEARLY || ""
).trim();

export const PADDLE_PRICE_LIFETIME = (
  process.env.NEXT_PUBLIC_PADDLE_PRICE_LIFETIME || ""
).trim();

export const PRO_DISCOUNT_CODE = (
  process.env.NEXT_PUBLIC_PRO_DISCOUNT_CODE || "STUDY1"
)
  .trim()
  .toUpperCase();

export const PRO_YEARLY_DISCOUNT_CODE = (
  process.env.NEXT_PUBLIC_PRO_YEARLY_DISCOUNT_CODE || "STUDY1YEAR"
)
  .trim()
  .toUpperCase();

export const PADDLE_DISCOUNT_ID_1USD = (
  process.env.NEXT_PUBLIC_PADDLE_DISCOUNT_ID || ""
).trim();

export const PADDLE_PRICE_MONTHLY_1USD = (
  process.env.NEXT_PUBLIC_PADDLE_PRICE_MONTHLY_1USD || ""
).trim();

export const PADDLE_DISCOUNT_ID_YEARLY_12USD = (
  process.env.NEXT_PUBLIC_PADDLE_DISCOUNT_ID_YEARLY || ""
).trim();

export const PADDLE_PRICE_YEARLY_12USD = (
  process.env.NEXT_PUBLIC_PADDLE_PRICE_YEARLY_12USD || ""
).trim();

export const PRICING = {
  currency: "USD",
  free: {
    name: "Free",
    badge: "Starter",
    priceLabel: "$0",
    cadenceLabel: "forever",
    description:
      "Core focus tools, streaks, and friends leaderboards across web and Android.",
    features: [
      "Stopwatch, Pomodoro (25/5, 50/10, custom) & Focus Mode",
      "Up to 5 color-coded subjects & exam countdowns",
      "Daily study streaks & weekly stacked bar charts",
      "Friends leaderboard & live studying status",
      "Cloud sync across Web & Android APK",
    ],
  },
  pro: {
    name: "StudyTracker Pro",
    badge: "Most Popular",
    monthlyPrice: 3,
    monthlyPriceLabel: "$3",
    discountedMonthlyPrice: 1,
    discountedMonthlyPriceLabel: "$1",
    yearlyPrice: 30,
    yearlyPriceLabel: "$30",
    discountedYearlyPrice: 12,
    discountedYearlyPriceLabel: "$12",
    discountedYearlyMonthlyEquivalent: "1.00",
    yearlyMonthlyEquivalent: "2.50",
    yearlySavingsPercent: 17,
    lifetimePrice: 49,
    lifetimePriceLabel: "$49",
    description:
      "Full analytics, distraction & screen-time guard, profile customization, and unlimited planning.",
    features: [
      "Everything in Free",
      "Unlimited subjects, exam countdowns & Exam Study Planner",
      "Screen Time Guard & Strict Distraction Blocker (tracks & blocks YouTube, TikTok & IG)",
      "2 Monthly Streak Freezes (Streak Shield) & Pro Badge",
      "Built-in Focus Soundscapes (Rain, Brown Noise, Lo-Fi) & 4 Pro Themes",
      "Advanced analytics, Weekly PNG Reports, Google Calendar .ics & CSV export",
      "Custom profile GIF banners & animated effects",
    ],
  },
} as const;
