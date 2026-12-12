import type { Metadata } from "next";
import PublicProfileClient from "@/components/public-profile-client";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}): Promise<Metadata> {
  const { username } = await params;
  const clean = decodeURIComponent(username || "").trim().replace(/^@+/, "");

  return {
    title: clean ? `@${clean} · StudyTracker Profile` : "Public Study Profile",
    description: clean
      ? `See @${clean}'s study streak, weekly focus hours, and exam countdowns on StudyTracker.`
      : "Public study stats and exam countdowns on StudyTracker.",
  };
}

export default async function PublicProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const decoded = decodeURIComponent(username || "").trim().replace(/^@+/, "");

  return <PublicProfileClient username={decoded} />;
}
