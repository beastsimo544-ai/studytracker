"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("StudyTracker global boundary error:", error);
  }, [error]);

  return (
    <html lang="en">
      <body className="flex min-h-dvh items-center justify-center bg-[#09090b] p-4 text-[#f4f4f5] antialiased">
        <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#111113] p-6 text-center shadow-2xl">
          <h1 className="text-xl font-bold text-white">StudyTracker Recovery</h1>
          <p className="mt-2 text-xs leading-relaxed text-white/65">
            An unexpected application error occurred. Your saved study sessions
            and settings remain safe.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="mt-5 h-10 rounded-xl bg-white px-5 text-sm font-semibold text-black hover:bg-white/90"
          >
            Reload App
          </button>
        </div>
      </body>
    </html>
  );
}
