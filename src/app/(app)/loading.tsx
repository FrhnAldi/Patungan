export default function Loading() {
  return (
    <div className="animate-pulse space-y-6" aria-busy="true" aria-label="Memuat">
      <div className="space-y-2">
        <div className="h-4 w-24 rounded-md bg-line" />
        <div className="h-8 w-56 rounded-md bg-line" />
      </div>
      <div className="h-40 rounded-xl bg-line/80" />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="h-28 rounded-[var(--radius-card)] bg-line/60" />
        <div className="h-28 rounded-[var(--radius-card)] bg-line/60" />
        <div className="h-28 rounded-[var(--radius-card)] bg-line/60" />
        <div className="h-28 rounded-[var(--radius-card)] bg-line/60" />
      </div>
    </div>
  );
}
