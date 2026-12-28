import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getJson, requireUser } from '@/lib/api';
import type { TankResponse } from '@/lib/api-types';
import { DipForm } from '../forms';

export const metadata: Metadata = { title: 'Record a dip' };

export default async function DipPage() {
  if ((await requireUser()).role !== 'OPERATIONS') notFound();
  const tanks = await getJson<TankResponse[]>('/tanks');
  return (
    <div className="max-w-xl">
      <Link href="/reconciliation" className="link inline-flex min-h-11 items-center">
        Reconciliation
      </Link>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight">Record a dip</h1>
      <p className="mt-2 text-slate-700">
        A dip measures what is really in the tank. It is saved with the time now, so enter it as you
        take it, while no truck is loading from the tank.
      </p>
      <DipForm tanks={tanks} />
    </div>
  );
}
