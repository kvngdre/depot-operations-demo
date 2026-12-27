import type { ReactNode } from 'react';

/** Fills the place of a list that has nothing to show. */
export function Notice({ children }: { children: ReactNode }) {
  return <div className="card mt-6 p-8 text-center text-slate-700">{children}</div>;
}
