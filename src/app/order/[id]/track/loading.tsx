export default function OrderTrackingLoading() {
  return (
    <div className="min-h-screen bg-slate-50/70 dark:bg-zinc-950 animate-pulse">
      <div className="h-14 bg-white dark:bg-zinc-950 border-b border-zinc-200/80 dark:border-zinc-800 px-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-4 w-36 rounded-md bg-zinc-200 dark:bg-zinc-800" />
        </div>
        <div className="h-7 w-16 rounded-full bg-zinc-200 dark:bg-zinc-800" />
      </div>
      <div className="container mx-auto max-w-3xl px-3 py-4 space-y-4">
        <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-5 space-y-4">
          <div className="h-5 w-44 rounded bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-2 w-full rounded-full bg-zinc-100 dark:bg-zinc-800" />
          <div className="space-y-3 pt-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-zinc-200 dark:bg-zinc-800 shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3.5 w-32 rounded bg-zinc-200 dark:bg-zinc-800" />
                  <div className="h-2.5 w-48 rounded bg-zinc-100 dark:bg-zinc-800" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
