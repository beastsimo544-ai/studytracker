import type { MetadataRoute } from "next";

export const dynamic = "force-static";

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://studyingtracker.com"
).replace(/\/+$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: [
          "/",
          "/timer",
          "/pomodoro-timer",
          "/study-with-friends",
          "/exam-countdown",
          "/pricing",
          "/download",
          "/register",
          "/terms",
          "/privacy",
          "/refund",
        ],
        disallow: [
          "/api/",
          "/invite/",
          "/dashboard",
          "/history",
          "/subject",
          "/friends",
          "/profile",
          "/settings",
          "/reset-password",
          "/login",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
