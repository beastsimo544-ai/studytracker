export function DashboardSkeleton() {
  return (
    <main className="mx-auto w-full max-w-6xl overflow-x-clip px-4 py-5 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="st-skeleton h-8 w-40 rounded-xl" />
          <div className="st-skeleton mt-2 h-4 w-56 rounded-lg" />
        </div>
        <div className="flex items-center gap-2">
          <div className="st-skeleton h-10 w-28 rounded-xl" />
          <div className="st-skeleton h-10 w-28 rounded-xl" />
          <div className="st-skeleton h-10 w-32 rounded-xl" />
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5"
          >
            <div className="st-skeleton h-3 w-16 rounded" />
            <div className="st-skeleton mt-3 h-7 w-24 rounded-lg" />
          </div>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.05fr_1.45fr]">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4"
            >
              <div className="st-skeleton h-3 w-20 rounded" />
              <div className="st-skeleton mt-3 h-6 w-16 rounded-lg" />
              <div className="st-skeleton mt-2 h-3 w-24 rounded" />
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
          <div className="st-skeleton h-4 w-32 rounded" />
          <div className="st-skeleton mt-3 h-7 w-40 rounded-lg" />
          <div className="st-skeleton mt-3 h-2.5 w-full rounded-full" />
          <div className="mt-5 space-y-2.5">
            <div className="st-skeleton h-10 w-full rounded-xl" />
            <div className="st-skeleton h-10 w-full rounded-xl" />
            <div className="st-skeleton h-10 w-full rounded-xl" />
          </div>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="h-72 rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
          <div className="st-skeleton h-5 w-36 rounded-lg" />
          <div className="st-skeleton mt-4 h-48 w-full rounded-xl" />
        </div>
        <div className="h-72 rounded-2xl border border-white/[0.08] bg-[#111113] p-5">
          <div className="st-skeleton h-5 w-36 rounded-lg" />
          <div className="st-skeleton mt-4 h-48 w-full rounded-xl" />
        </div>
      </div>
    </main>
  );
}

export function FriendsSkeleton() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="st-skeleton h-8 w-44 rounded-xl" />
          <div className="st-skeleton mt-2 h-4 w-64 rounded-lg" />
        </div>
        <div className="st-skeleton h-10 w-36 rounded-xl" />
      </div>

      <div className="mt-5 flex gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="st-skeleton h-9 w-24 rounded-xl" />
        ))}
      </div>

      <div className="mt-5 space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-4 rounded-2xl border border-white/[0.08] bg-[#111113] p-4"
          >
            <div className="flex items-center gap-3">
              <div className="st-skeleton h-6 w-6 rounded-md" />
              <div className="st-skeleton h-11 w-11 rounded-full" />
              <div>
                <div className="st-skeleton h-4 w-28 rounded" />
                <div className="st-skeleton mt-2 h-3 w-20 rounded" />
              </div>
            </div>
            <div className="flex gap-2">
              <div className="st-skeleton h-10 w-20 rounded-xl" />
              <div className="st-skeleton h-10 w-20 rounded-xl" />
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}

export function ProfileSkeleton() {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <div className="overflow-hidden rounded-3xl border border-white/[0.08] bg-[#111113]">
        <div className="st-skeleton h-32 w-full sm:h-40" />
        <div className="px-5 pb-6">
          <div className="-mt-10 h-20 w-20 rounded-full border-4 border-[#111113] bg-zinc-800" />
          <div className="st-skeleton mt-3 h-6 w-40 rounded-lg" />
          <div className="st-skeleton mt-2 h-4 w-64 rounded" />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4"
          >
            <div className="st-skeleton h-3 w-16 rounded" />
            <div className="st-skeleton mt-3 h-7 w-24 rounded-lg" />
          </div>
        ))}
      </div>
    </main>
  );
}

export function HistorySkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111113]">
      {Array.from({ length: 6 }).map((_, i) => (
        <div
          key={i}
          className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-4 last:border-b-0 sm:px-5"
        >
          <div className="min-w-0 flex-1">
            <div className="st-skeleton h-4 w-36 rounded" />
            <div className="st-skeleton mt-2 h-3 w-52 rounded" />
          </div>
          <div className="st-skeleton h-5 w-14 rounded" />
        </div>
      ))}
    </div>
  );
}
