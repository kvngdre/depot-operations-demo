'use client';

import { LitresField, ReasonField, TankField } from '@/components/fields';
import { ResultMessage } from '@/components/result-message';
import type { TankResponse } from '@/lib/api-types';
import type { ReconciliationAction } from '@/lib/reconciliation';
import { useSubmit } from '@/lib/use-submit';
import { closeVariance, recordDip, replaceDip } from './actions';

export function DipForm({ tanks }: { tanks: TankResponse[] }) {
  const { result, pending, message, form } = useSubmit(recordDip);
  return (
    <form {...form} aria-label="Record a dip" className="card mt-6 space-y-5 p-4 sm:p-6">
      <TankField tanks={tanks} />
      <LitresField name="measuredLitres" label="Measured volume, in litres" />
      <ResultMessage result={result} pending={pending} ref={message} />
      <button disabled={pending} className="button-primary w-full sm:w-auto">
        {pending ? 'Saving…' : 'Save dip'}
      </button>
    </form>
  );
}

/** Stays on the page after closing, so the message that it worked is not lost. */
export function CloseForm({ id, actions }: { id: string; actions: ReconciliationAction[] }) {
  const { result, pending, message, form } = useSubmit(closeVariance);
  return (
    <div className="mt-4 space-y-4 empty:hidden">
      <ResultMessage result={result} pending={pending} ref={message} />
      {actions.includes('close') && (
        <form {...form} aria-label="Close this variance" className="space-y-4">
          <input type="hidden" name="id" value={id} />
          <ReasonField
            label="Why is there a difference?"
            hint="For example: meter 2 under-read, recalibrated today."
          />
          <button disabled={pending} className="button-primary">
            {pending ? 'Closing…' : 'Close variance'}
          </button>
        </form>
      )}
    </div>
  );
}

export function ReplaceForm({ id }: { id: string }) {
  const { result, pending, message, form } = useSubmit(replaceDip);
  return (
    <details className="card px-4 sm:px-6" open={result.message ? true : undefined}>
      <summary className="cursor-pointer py-4 font-medium text-sky-800">
        Replace a wrong reading
      </summary>
      <form {...form} aria-label="Replace this reading" className="space-y-4 pb-4 sm:pb-6">
        <p className="text-slate-700">
          Use this if the dipstick was misread. This reading is kept and marked as replaced. Admin
          must approve the new one.
        </p>
        <input type="hidden" name="id" value={id} />
        <LitresField name="measuredLitres" label="Right reading, in litres" />
        <ReasonField label="What was wrong?" />
        <ResultMessage result={result} pending={pending} ref={message} />
        <button disabled={pending} className="button-primary">
          {pending ? 'Saving…' : 'Replace reading'}
        </button>
      </form>
    </details>
  );
}
