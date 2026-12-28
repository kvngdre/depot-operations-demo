import { Suspense } from 'react';
import { callApi } from '@/lib/api';
import type { DemoResponse } from '@/lib/api-types';
import { formatTime } from '@/lib/format';
import { RefreshAfter } from './refresh-after';

export function DemoNotice() {
  return (
    <p className="bg-amber-100 px-4 py-2 text-center text-sm text-amber-950">
      Demo system. All companies, people, trucks and volumes are fictional.{' '}
      <Suspense>
        <NextReset />
      </Suspense>
    </p>
  );
}

/** Left out if the API does not answer, because the page itself will say so. */
async function NextReset() {
  const response = await callApi('/demo').catch(() => undefined);
  if (!response?.ok) return null;
  const { nextResetAt } = (await response.json()) as DemoResponse;
  if (!nextResetAt) return null;
  return (
    <>
      Next data reset: <time dateTime={nextResetAt}>{formatTime(nextResetAt)}</time> Lagos time.
      <RefreshAfter time={nextResetAt} />
    </>
  );
}
