'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

interface Props {
  href: string;
  onClick: () => void;
  children: ReactNode;
}

export function NavLink({ href, onClick, children }: Props) {
  const path = usePathname();
  const current = path === href || (href !== '/' && path.startsWith(`${href}/`));
  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={current ? 'page' : undefined}
      className="flex min-h-11 items-center rounded-md px-2 font-medium hover:bg-slate-100 aria-[current=page]:text-sky-800 aria-[current=page]:underline aria-[current=page]:decoration-2 aria-[current=page]:underline-offset-8 sm:px-3"
    >
      {children}
    </Link>
  );
}
