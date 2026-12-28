'use client';

import { type ReactNode, useState } from 'react';
import { LiveUpdates } from './live-updates';
import { NavLink } from './nav-link';

interface Props {
  links: { href: string; label: string }[];
  /** Who is signed in, and the button to sign out. */
  children: ReactNode;
}

/** One row on a phone, with the rest behind a button. Everything is in view on a larger screen. */
export function SiteMenu({ links, children }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <header
      className="border-b border-slate-200 bg-white"
      onKeyDown={(event) => event.key === 'Escape' && setOpen(false)}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 px-4 py-1 sm:py-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls="site-menu"
          onClick={() => setOpen(!open)}
          className="-ml-2 flex min-h-11 items-center gap-2 rounded-md px-2 font-medium hover:bg-slate-100 sm:hidden"
        >
          <span aria-hidden="true">{open ? '✕' : '☰'}</span> Menu
        </button>
        <div className="sm:order-2 sm:ml-auto">
          <LiveUpdates />
        </div>
        <div id="site-menu" className={`w-full pb-2 sm:contents ${open ? '' : 'hidden'}`}>
          <nav aria-label="Main" className="-mx-2 flex flex-col sm:mx-0 sm:flex-row sm:gap-1">
            {links.map(({ href, label }) => (
              <NavLink key={href} href={href} onClick={() => setOpen(false)}>
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-2 flex items-center justify-between gap-3 border-t border-slate-200 pt-2 text-sm sm:order-3 sm:mt-0 sm:border-0 sm:pt-0">
            {children}
          </div>
        </div>
      </div>
    </header>
  );
}
