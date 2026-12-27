'use client';

import { LitresField, ReasonField } from '@/components/fields';
import { ResultMessage } from '@/components/result-message';
import type { ListedMovement } from '@/lib/api-types';
import { formatLitres } from '@/lib/format';
import { useSubmit } from '@/lib/use-submit';
import { correctReceipt } from './actions';

export function CorrectReceipt({ receipt }: { receipt: ListedMovement }) {
  const { result, pending, message, form } = useSubmit(correctReceipt);
  return (
    <>
      <ResultMessage result={result} pending={pending} ref={message} />
      {/* Kept mounted after a correction, so the message above stays on screen. */}
      {!receipt.reversed && (
        <details className="mt-1">
          <summary className="cursor-pointer py-2.5 font-medium text-sky-800">
            Correct this receipt<span className="sr-only"> #{receipt.id}</span>
          </summary>
          <form {...form} className="max-w-md space-y-4 pb-2">
            <p className="text-sm text-slate-700">
              Entered as {formatLitres(receipt.litres)}. That entry stays, and new entries put it
              right.
            </p>
            <input type="hidden" name="id" value={receipt.id} />
            <LitresField
              name="litres"
              label="Right volume, in litres"
              hint="Enter 0 if there was no such delivery."
            />
            <ReasonField label="Reason for the correction" />
            <button disabled={pending} className="button-primary">
              {pending ? 'Saving…' : 'Save correction'}
            </button>
          </form>
        </details>
      )}
    </>
  );
}
