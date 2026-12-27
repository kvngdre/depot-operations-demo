import type { RefObject } from 'react';
import type { Result } from '@/lib/use-submit';

export function ResultMessage(props: {
  result: Result;
  pending: boolean;
  ref: RefObject<HTMLParagraphElement | null>;
}) {
  const { result, pending, ref } = props;
  if (pending || !result.message) return null;
  return (
    <p
      ref={ref}
      tabIndex={-1}
      role={result.ok ? 'status' : 'alert'}
      className={`rounded-md border px-3 py-2 ${
        result.ok
          ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
          : 'border-red-300 bg-red-50 text-red-900'
      }`}
    >
      {!result.ok && <strong className="font-semibold">Not done. </strong>}
      {result.message}
    </p>
  );
}
