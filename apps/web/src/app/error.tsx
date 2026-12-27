'use client';

import { LoadError } from '@/components/load-error';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <LoadError reset={reset} />
    </main>
  );
}
