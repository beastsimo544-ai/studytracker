import type { Metadata } from "next";
import InviteLandingClient from "@/components/invite-landing-client";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const cleanCode = decodeURIComponent(code || "").trim().toUpperCase();

  return {
    title: cleanCode
      ? `Invite ${cleanCode} — Get 1 Month of Pro Free`
      : "Friend Invite — Get 1 Month of Pro Free",
    description:
      "Join StudyTracker via a friend invite link and study 10 hours across 5 distinct days to unlock 1 Month of StudyTracker Pro for free.",
    robots: {
      index: false,
      follow: false,
    },
  };
}

export default async function InvitePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const decodedCode = decodeURIComponent(code || "");

  return <InviteLandingClient code={decodedCode} />;
}
