import type { Metadata } from 'next';
import { PageNotFound } from '@/components/page-not-found';

export const metadata: Metadata = { title: 'Page not found' };

/** For addresses that match no page at all. */
export default function NotFound() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <PageNotFound />
    </main>
  );
}
