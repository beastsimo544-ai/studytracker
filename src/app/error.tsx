"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("StudyTracker boundary error:", error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[70vh] w-full max-w-lg items-center justify-center px-4 py-12">
      <div className="w-full rounded-2xl border border-white/[0.1] bg-[#111113] p-6 text-center shadow-2xl sm:p-8">
        <span className="inline-flex rounded-full border border-rose-500/35 bg-rose-500/15 px-3 py-1 text-[11px] font-semibold text-rose-200">
          Something went wrong
        </span>
        <h1 className="mt-3 text-xl font-bold text-white sm:text-2xl">
          Unexpected Error
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-white/60 sm:text-sm">
          Don&apos;t worry — your study sessions are safely saved in Supabase. Try
          reloading this screen or returning to your Dashboard.
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => reset()}
            className="h-10 rounded-xl bg-white px-5 text-xs font-semibold text-black transition hover:bg-white/90 sm:text-sm"
          >
            Try Again
          </button>
          <Link
            href="/dashboard"
            className="inline-flex h-10 items-center rounded-xl border border-white/15 bg-[#09090b] px-4 text-xs font-medium text-white/85 transition hover:border-white/30 hover:text-white sm:text-sm"
          >
            Go to Dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
