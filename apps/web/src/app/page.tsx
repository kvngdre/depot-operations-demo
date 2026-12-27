import { isApiHealthy } from '@/lib/api';

// Checked on every request, not once at build time.
export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const healthy = await isApiHealthy();

  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Depot Operations Demo</h1>
      <p className="mt-3 text-slate-700">
        Truck scheduling, loading and stock reconciliation for a petroleum depot. Sign-in and
        screens are still being built.
      </p>
      <p className="mt-8 flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <span
          aria-hidden="true"
          className={`size-3 shrink-0 rounded-full ${healthy ? 'bg-emerald-600' : 'bg-red-600'}`}
        />
        {healthy
          ? 'The API and database are running.'
          : 'The API or database is not responding. Reload the page to try again.'}
      </p>
    </main>
  );
}
