export default function CheckoutLoading() {
  return (
    <div className="min-h-screen bg-slate-50/70 dark:bg-zinc-950 animate-pulse">
      <div className="h-14 bg-white dark:bg-zinc-950 border-b border-zinc-200/80 dark:border-zinc-800 px-4 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-full bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-4 w-24 rounded-md bg-zinc-200 dark:bg-zinc-800" />
        </div>
        <div className="h-6 w-24 rounded-full bg-zinc-200 dark:bg-zinc-800" />
      </div>
      <div className="container mx-auto max-w-5xl px-3 py-4 space-y-3">
        <div className="h-36 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800" />
        <div className="h-16 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800" />
        <div className="h-40 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800" />
      </div>
    </div>
  )
}
