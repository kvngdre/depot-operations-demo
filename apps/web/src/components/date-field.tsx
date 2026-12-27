'use client';

import { useId, useState } from 'react';
import { dateInWords } from '@/lib/format';

/**
 * A date box with the chosen date in words above it. Browsers show the box in the visitor's own
 * format, so 03/04/2026 could mean either 3 April or 4 March.
 */
export function DateField(props: {
  name: string;
  label: string;
  defaultValue?: string;
  min?: string;
  max?: string;
  required?: boolean;
}) {
  const { label, defaultValue = '', ...input } = props;
  const [value, setValue] = useState(defaultValue);
  const id = useId();
  return (
    <div className="text-sm font-medium">
      <div className="flex flex-wrap justify-between gap-x-3">
        <label htmlFor={id}>{label}</label>
        <span id={`${id}-words`} aria-live="polite" className="font-normal text-slate-700">
          {dateInWords(value)}
        </span>
      </div>
      <input
        {...input}
        id={id}
        type="date"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-describedby={`${id}-words`}
        className="field mt-1"
      />
    </div>
  );
}
