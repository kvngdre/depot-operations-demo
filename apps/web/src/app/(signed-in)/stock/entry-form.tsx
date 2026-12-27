'use client';

import Link from 'next/link';
import { type ReactNode, useState } from 'react';
import { LitresField, ReasonField, TankField, WhenFields } from '@/components/fields';
import { ResultMessage } from '@/components/result-message';
import type { TankResponse } from '@/lib/api-types';
import { type Result, useSubmit } from '@/lib/use-submit';
import { recordAdjustment, recordReceipt } from './actions';

interface Props {
  tanks: TankResponse[];
  chosen?: string;
  today: string;
}
type Action = (state: Result, form: FormData) => Promise<Result>;

/**
 * Once an entry is saved the form gives way to the result, so pressing the button again cannot
 * save it twice. "Record another" starts a fresh form.
 */
function EntryForm(props: {
  name: string;
  action: Action;
  button: string;
  another: () => void;
  children: ReactNode;
}) {
  const { result, pending, message, form } = useSubmit(props.action);
  const saved = result.ok && !pending;
  return (
    <div className="card mt-6 space-y-5 p-4 sm:p-6">
      {!saved && (
        <form {...form} aria-label={props.name} className="space-y-5">
          {props.children}
          <ResultMessage result={result} pending={pending} ref={message} />
          <button disabled={pending} className="button-primary w-full sm:w-auto">
            {pending ? 'Saving…' : props.button}
          </button>
        </form>
      )}
      {saved && (
        <>
          <ResultMessage result={result} pending={pending} ref={message} />
          <div className="flex flex-wrap gap-3">
            <Link href="/stock" className="button-secondary">
              See the stock record
            </Link>
            <button type="button" onClick={props.another} className="button-secondary">
              Record another
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function ReceiptForm({ tanks, chosen, today }: Props) {
  const [round, setRound] = useState(0);
  return (
    <EntryForm
      key={round}
      name="Record a receipt"
      action={recordReceipt}
      button="Save receipt"
      another={() => setRound(round + 1)}
    >
      <TankField tanks={tanks} chosen={chosen} />
      <LitresField name="litres" label="Volume received, in litres" min={1} />
      <label className="block text-sm font-medium">
        Delivery note number
        <input name="reference" required maxLength={60} className="field mt-1" />
      </label>
      <WhenFields today={today} />
    </EntryForm>
  );
}

export function AdjustmentForm({ tanks, chosen, today }: Props) {
  const [round, setRound] = useState(0);
  return (
    <EntryForm
      key={round}
      name="Record an adjustment"
      action={recordAdjustment}
      button="Save adjustment"
      another={() => setRound(round + 1)}
    >
      <TankField tanks={tanks} chosen={chosen} />
      <fieldset>
        <legend className="text-sm font-medium">What happened to the stock?</legend>
        <div className="mt-1 flex flex-wrap gap-x-6">
          {[
            ['remove', 'Fuel was lost or removed'],
            ['add', 'Fuel was added'],
          ].map(([value, label]) => (
            <label key={value} className="flex min-h-11 items-center gap-2">
              <input
                type="radio"
                name="direction"
                value={value}
                defaultChecked={value === 'remove'}
                className="size-5"
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <LitresField name="litres" label="Volume in litres" min={1} />
      <ReasonField label="Reason" hint="For example: spill at bay 2 during hose change." />
      <WhenFields today={today} />
    </EntryForm>
  );
}
