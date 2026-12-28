import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getJson, requireUser } from '@/lib/api';
import type { TankResponse } from '@/lib/api-types';
import { lagosDay } from '@/lib/format';
import { AdjustmentForm } from '../entry-form';

export const metadata: Metadata = { title: 'Record an adjustment' };

export default async function AdjustmentPage() {
  if ((await requireUser()).role !== 'ADMIN') notFound();
  const tanks = await getJson<TankResponse[]>('/tanks');
  return (
    <div className="max-w-xl">
      <Link href="/stock" className="link inline-flex min-h-11 items-center">
        Stock
      </Link>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Record an adjustment</h1>
      <p className="mt-2 text-slate-700">
        A known gain or loss since the tank’s last dip, such as a spill. Anything from before that
        dip has already been measured by it.
      </p>
      <AdjustmentForm tanks={tanks} today={lagosDay(Date.now())} />
    </div>
  );
}
