import Link from 'next/link';
import { requireUser } from '@/lib/api';
import type { UserRole } from '@/lib/api-types';

const DUTIES: Record<UserRole, string> = {
  ADMIN: 'You manage users, tanks, products and trucks, and can view everything.',
  OPERATIONS: 'You approve orders, schedule trucks, and record loading and tank dips.',
  FINANCE: 'You confirm payments, and can view orders and stock reports.',
  CUSTOMER: 'You place orders and track their progress.',
};

export default async function HomePage() {
  const user = await requireUser();

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Welcome, {user.name}</h1>
      <p className="mt-2 text-slate-700">{DUTIES[user.role]}</p>
      <p className="mt-6 rounded-lg border border-slate-200 bg-white p-4 text-slate-700">
        The order, truck and stock screens are still being built.
        {user.role === 'ADMIN' && (
          <>
            {' '}
            The{' '}
            <Link href="/audit" className="font-medium text-sky-800 underline">
              audit log
            </Link>{' '}
            is ready to explore.
          </>
        )}
      </p>
    </>
  );
}
