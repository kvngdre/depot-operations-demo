'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

const SECOND = 1_000;

/**
 * Loads the page's data again shortly after a reset, so nobody keeps working on records that are
 * gone. Anything typed into a form stays. The delay lets the reset finish, and varies so that open
 * pages do not all ask at once.
 */
export function RefreshAfter({ time }: { time: string }) {
  const router = useRouter();
  useEffect(() => {
    const delay = (15 + Math.random() * 15) * SECOND;
    const timer = setTimeout(() => router.refresh(), Date.parse(time) - Date.now() + delay);
    return () => clearTimeout(timer);
  }, [router, time]);
  return null;
}
