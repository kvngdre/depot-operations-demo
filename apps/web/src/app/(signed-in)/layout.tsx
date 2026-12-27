import Link from 'next/link';
import type { ReactNode } from 'react';
import { signOut } from '@/app/login/actions';
import { requireUser } from '@/lib/api';
import type { UserRole } from '@/lib/api-types';
import { humanise } from '@/lib/format';

/** Only decides which links to show. The API decides what each role may do. */
const LINKS: { href: string; label: string; roles: UserRole[] }[] = [
  { href: '/', label: 'Home', roles: ['ADMIN', 'OPERATIONS', 'FINANCE', 'CUSTOMER'] },
  { href: '/audit', label: 'Audit log', roles: ['ADMIN'] },
];

export default async function SignedInLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();

  return (
    <>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 px-4 py-2">
          <nav aria-label="Main" className="flex gap-1">
            {LINKS.filter((link) => link.roles.includes(user.role)).map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="flex min-h-11 items-center rounded-md px-3 font-medium hover:bg-slate-100"
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-3 text-sm">
            <span className="px-3 sm:px-0">
              {user.name} <span className="text-slate-600">({humanise(user.role)})</span>
            </span>
            <form action={signOut}>
              <button className="min-h-11 whitespace-nowrap rounded-md px-3 font-medium text-sky-800 hover:bg-slate-100">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
    </>
  );
}
