import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getJson, requireUser } from '@/lib/api';
import type { TankResponse } from '@/lib/api-types';
import { lagosDay } from '@/lib/format';
import { ReceiptForm } from '../entry-form';

export const metadata: Metadata = { title: 'Record a receipt' };

export default async function ReceiptPage() {
  if ((await requireUser()).role !== 'OPERATIONS') notFound();
  const tanks = (await getJson<TankResponse[]>('/tanks')).filter((tank) => tank.active);
  return (
    <div className="max-w-xl">
      <Link href="/stock" className="link inline-flex min-h-11 items-center">
        Stock
      </Link>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Record a receipt</h1>
      <p className="mt-2 text-slate-700">Fuel delivered into a tank.</p>
      <ReceiptForm tanks={tanks} today={lagosDay(Date.now())} />
    </div>
  );
}
