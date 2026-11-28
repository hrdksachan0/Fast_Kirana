export default function CategoryDetailLoading() {
  return (
    <div className="min-h-screen bg-slate-50/70 dark:bg-zinc-950 animate-pulse">
      <div className="h-14 bg-white dark:bg-zinc-950 border-b border-zinc-200/80 dark:border-zinc-800 px-4 flex items-center gap-3">
        <div className="w-8 h-8 rounded-full bg-zinc-200 dark:bg-zinc-800" />
        <div className="h-4 w-36 rounded-md bg-zinc-200 dark:bg-zinc-800" />
      </div>
      <div className="container mx-auto max-w-7xl px-3 py-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
        {Array.from({ length: 10 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800 p-2.5 space-y-2.5"
          >
            <div className="aspect-square w-full rounded-xl bg-zinc-100 dark:bg-zinc-800" />
            <div className="h-3.5 w-4/5 rounded bg-zinc-200 dark:bg-zinc-800" />
            <div className="h-3 w-1/2 rounded bg-zinc-100 dark:bg-zinc-800" />
            <div className="flex items-center justify-between pt-1">
              <div className="h-4 w-12 rounded bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-7 w-14 rounded-lg bg-zinc-200 dark:bg-zinc-800" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
