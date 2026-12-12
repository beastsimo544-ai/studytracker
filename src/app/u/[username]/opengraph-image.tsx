import { createClient } from "@supabase/supabase-js";
import { ImageResponse } from "next/og";

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = "image/png";

type PublicStats = {
  found?: boolean;
  username?: string;
  current_streak?: number;
  week_study_seconds?: number;
  total_study_seconds?: number;
  days_studied?: number;
};

function fmtHours(secs = 0): string {
  const hrs = Math.round((secs / 3600) * 10) / 10;
  return `${hrs}h`;
}

export default async function PublicProfileOgImage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const cleanUsername = decodeURIComponent(username || "")
    .trim()
    .replace(/^@+/, "");

  let stats: PublicStats = {};
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (supabaseUrl && supabaseKey && cleanUsername) {
    try {
      const client = createClient(supabaseUrl, supabaseKey);
      const { data } = await client.rpc("get_public_study_profile", {
        target_username: cleanUsername,
      });
      if (data && typeof data === "object") {
        stats = data as PublicStats;
      }
    } catch {
      // Fallback to generic branded card
    }
  }

  const displayHandle = `@${stats.username || cleanUsername || "student"}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px",
          background:
            "radial-gradient(circle at top left, #064e3b 0%, #09090b 55%, #09090b 100%)",
          color: "#f4f4f5",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "12px",
                background: "#10b981",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#09090b",
                fontWeight: 800,
                fontSize: "24px",
              }}
            >
              S
            </div>
            <div style={{ fontSize: "26px", fontWeight: 700, color: "#10b981" }}>
              StudyTracker
            </div>
          </div>
          <div
            style={{
              padding: "8px 18px",
              borderRadius: "999px",
              border: "1px solid rgba(16,185,129,0.4)",
              background: "rgba(16,185,129,0.14)",
              color: "#a7f3d0",
              fontSize: "20px",
              fontWeight: 600,
            }}
          >
            studyingtracker.com
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div style={{ fontSize: "64px", fontWeight: 800, letterSpacing: "-0.02em" }}>
            {displayHandle}
          </div>
          <div style={{ fontSize: "28px", color: "rgba(244,244,245,0.72)" }}>
            Live Study Stats, Streak &amp; Exam Countdowns
          </div>
        </div>

        <div style={{ display: "flex", gap: "24px" }}>
          {[
            { label: "Current Streak", value: `${stats.current_streak || 0}d 🔥` },
            { label: "This Week", value: fmtHours(stats.week_study_seconds || 0) },
            { label: "Total Logged", value: fmtHours(stats.total_study_seconds || 0) },
            { label: "Days Studied", value: `${stats.days_studied || 0}` },
          ].map((card) => (
            <div
              key={card.label}
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                padding: "24px",
                borderRadius: "20px",
                border: "1px solid rgba(255,255,255,0.14)",
                background: "rgba(17,17,19,0.85)",
              }}
            >
              <div style={{ fontSize: "20px", color: "rgba(244,244,245,0.6)" }}>
                {card.label}
              </div>
              <div style={{ marginTop: "8px", fontSize: "40px", fontWeight: 800 }}>
                {card.value}
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size }
  );
}
