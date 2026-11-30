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
          "/pricing",
          "/timer",
          "/download",
          "/login",
          "/register",
          "/terms",
          "/privacy",
          "/refund",
        ],
        disallow: [
          "/dashboard",
          "/history",
          "/subject",
          "/friends",
          "/settings",
          "/reset-password",
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
