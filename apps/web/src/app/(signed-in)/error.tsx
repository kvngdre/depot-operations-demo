'use client';

import { LoadError } from '@/components/load-error';

/** Keeps the menu on screen when only the page inside it failed. */
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <LoadError reset={reset} />;
}
