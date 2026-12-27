import Link from 'next/link';
import { requireUser } from '@/lib/api';
import type { UserRole } from '@/lib/api-types';

const DUTIES: Record<UserRole, string> = {
  ADMIN: 'You manage users, tanks, products and trucks, and can view everything.',
  OPERATIONS: 'You approve orders, schedule trucks, and record loading and tank dips.',
  FINANCE: 'You confirm payments, and can view orders and stock reports.',
  CUSTOMER: 'You place orders and track their progress.',
};
const STARTING_POINTS: Record<UserRole, [href: string, title: string, detail: string][]> = {
  ADMIN: [
    ['/orders', 'All orders', 'Follow any order from payment to dispatch.'],
    ['/schedule', 'Truck schedule', 'See today’s trucks by bay and time.'],
    ['/audit', 'Audit log', 'See who changed what, and when.'],
  ],
  OPERATIONS: [
    ['/orders?status=PAID', 'Orders to approve', 'Paid, and waiting for you.'],
    ['/orders?status=APPROVED', 'Orders that need a truck', 'Choose a truck, bay, tank and time.'],
    ['/schedule', 'Truck schedule', 'See today’s trucks by bay and time.'],
  ],
  FINANCE: [
    ['/orders?status=PENDING_PAYMENT', 'Payments to confirm', 'Orders waiting for you.'],
    ['/orders', 'All orders', 'See every order and its progress.'],
  ],
  CUSTOMER: [
    ['/orders/new', 'Place an order', 'Choose a product and volume.'],
    ['/orders', 'Your orders', 'See where each order is.'],
  ],
};

export default async function HomePage() {
  const user = await requireUser();

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Welcome, {user.name}</h1>
      <p className="mt-2 text-slate-700">{DUTIES[user.role]}</p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {STARTING_POINTS[user.role].map(([href, title, detail]) => (
          <li key={href} className="card relative p-4 focus-within:bg-slate-50 hover:bg-slate-50">
            <Link href={href} className="link after:absolute after:inset-0">
              {title}
            </Link>
            <p className="mt-1 text-slate-700">{detail}</p>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-sm text-slate-600">The stock screens are still being built.</p>
    </>
  );
}
