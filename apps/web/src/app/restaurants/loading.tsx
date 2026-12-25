export default function RestaurantsLoading() {
  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      <div className="mb-7 space-y-3">
        <div className="h-3 w-32 animate-pulse rounded-full bg-[var(--bg-cream-deep)]" />
        <div className="h-9 w-64 animate-pulse rounded-xl bg-[var(--bg-cream-deep)]" />
        <div className="h-4 w-96 max-w-full animate-pulse rounded-full bg-[var(--bg-cream-deep)]" />
      </div>
      <div className="mb-6 h-40 animate-pulse rounded-2xl border border-[var(--border-warm)] bg-white" />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div
            key={idx}
            className="h-72 animate-pulse rounded-2xl border border-[var(--border-warm)] bg-white"
          />
        ))}
      </div>
    </main>
  );
}
