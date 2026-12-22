export default function MenuLoading() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-6 h-4 w-36 animate-pulse rounded-full bg-[var(--bg-cream-deep)]" />
      <div className="h-72 animate-pulse rounded-[2rem] border border-[var(--border-warm)] bg-white" />
      <div className="mt-10 space-y-3.5">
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
