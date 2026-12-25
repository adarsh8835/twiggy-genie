export default function MenuLoading() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="mb-5 h-4 w-36 animate-pulse rounded-full bg-[var(--bg-cream-deep)]" />
      <div className="h-64 animate-pulse rounded-3xl border border-[var(--border-warm)] bg-white" />
      <div className="mt-8 h-12 animate-pulse rounded-2xl border border-[var(--border-warm)] bg-white" />
      <div className="mt-4 space-y-3">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div
            key={idx}
            className="h-28 animate-pulse rounded-2xl border border-[var(--border-warm)] bg-white"
          />
        ))}
      </div>
    </main>
  );
}
