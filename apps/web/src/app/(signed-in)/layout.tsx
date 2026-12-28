import type { ReactNode } from 'react';
import { signOut } from '@/app/login/actions';
import { SiteMenu } from '@/components/site-menu';
import { requireUser } from '@/lib/api';
import type { UserRole } from '@/lib/api-types';
import { humanise } from '@/lib/format';

/** Only decides which links to show. The API decides what each role may do. */
const LINKS: { href: string; label: string; roles: UserRole[] }[] = [
  { href: '/', label: 'Home', roles: ['ADMIN', 'OPERATIONS', 'FINANCE', 'CUSTOMER'] },
  { href: '/orders', label: 'Orders', roles: ['ADMIN', 'OPERATIONS', 'FINANCE', 'CUSTOMER'] },
  { href: '/schedule', label: 'Schedule', roles: ['ADMIN', 'OPERATIONS'] },
  { href: '/stock', label: 'Stock', roles: ['ADMIN', 'OPERATIONS', 'FINANCE'] },
  {
    href: '/reconciliation',
    label: 'Reconciliation',
    roles: ['ADMIN', 'OPERATIONS', 'FINANCE'],
  },
  { href: '/audit', label: 'Audit log', roles: ['ADMIN'] },
];

export default async function SignedInLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();

  return (
    <>
      <SiteMenu links={LINKS.filter((link) => link.roles.includes(user.role))}>
        <span>
          {user.name} <span className="text-slate-600">({humanise(user.role)})</span>
        </span>
        <form action={signOut}>
          <button className="min-h-11 whitespace-nowrap rounded-md px-3 font-medium text-sky-800 hover:bg-slate-100">
            Sign out
          </button>
        </form>
      </SiteMenu>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </>
  );
}
