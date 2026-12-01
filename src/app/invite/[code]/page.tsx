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
      "Every new StudyTracker account starts with a 1-Month Free Pro Trial (no card required). Join via your friend's invite link to activate it on your Dashboard.",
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
