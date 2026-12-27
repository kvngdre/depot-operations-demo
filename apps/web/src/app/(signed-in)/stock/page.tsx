import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MovementList } from '@/components/movement-list';
import { Notice } from '@/components/notice';
import { TankCard } from '@/components/tank-card';
import { getJson, requireUser } from '@/lib/api';
import type { MovementPage, TankResponse } from '@/lib/api-types';
import { UUID } from '@/lib/send';
import { CorrectReceipt } from './correct-receipt';

export const metadata: Metadata = { title: 'Stock' };

export default async function StockPage({ searchParams }: PageProps<'/stock'>) {
  const { role } = await requireUser();
  if (role === 'CUSTOMER') notFound();

  const params = await searchParams;
  const tank = UUID.test(String(params.tank)) ? String(params.tank) : undefined;
  const cursor = /^[1-9]\d{0,14}$/.test(String(params.cursor)) ? String(params.cursor) : undefined;
  const query = new URLSearchParams({ limit: '20' });
  if (tank) query.set('tankId', tank);
  if (cursor) query.set('cursor', cursor);
  const [tanks, page] = await Promise.all([
    getJson<TankResponse[]>('/tanks'),
    getJson<MovementPage>(`/stock/movements?${query}`),
  ]);
  const href = (next?: string) =>
    `/stock?${new URLSearchParams({ ...(tank && { tank }), ...(next && { cursor: next }) })}`;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Stock</h1>
        {role === 'OPERATIONS' && (
          <Link href="/stock/receipt" className="button-primary inline-flex items-center">
            Record a receipt
          </Link>
        )}
        {role === 'ADMIN' && (
          <Link href="/stock/adjustment" className="button-primary inline-flex items-center">
            Record an adjustment
          </Link>
        )}
      </div>

      <h2 className="sr-only">Tanks</h2>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tanks.map((item) => (
          <TankCard key={item.id} tank={item} />
        ))}
      </ul>

      <h2 className="mt-8 text-lg font-semibold">Stock record</h2>
      <p className="mt-1 text-slate-700">
        Every change to stock, newest first. Entries are never edited or deleted. Times are
        Africa/Lagos.
      </p>
      <form
        key={tank}
        action="/stock"
        className="card mt-4 flex flex-wrap items-end gap-3 p-4 text-sm font-medium"
      >
        <label className="min-w-48 flex-1 sm:flex-none">
          Tank
          <select name="tank" defaultValue={tank ?? ''} className="field mt-1">
            <option value="">All tanks</option>
            {tanks.map((item) => (
              <option key={item.id} value={item.id}>
                {item.code}
              </option>
            ))}
          </select>
        </label>
        <button className="button-secondary">Show</button>
      </form>

      {page.items.length === 0 ? (
        <Notice>Nothing has been recorded for this tank yet.</Notice>
      ) : (
        <div className="card mt-4 px-4">
          <MovementList
            items={page.items}
            showTank
            extra={(item) =>
              role === 'ADMIN' && item.type === 'RECEIPT' && <CorrectReceipt receipt={item} />
            }
          />
        </div>
      )}
      <nav aria-label="Pages" className="mt-4 flex gap-3">
        {cursor && (
          <Link href={href()} className="button-secondary">
            Back to newest
          </Link>
        )}
        {page.nextCursor && (
          <Link href={href(String(page.nextCursor))} className="button-secondary">
            Older entries
          </Link>
        )}
      </nav>
    </>
  );
}
