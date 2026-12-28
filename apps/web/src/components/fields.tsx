import type { TankResponse } from '@/lib/api-types';
import { DateField } from './date-field';

export function LitresField(props: { name: string; label: string; hint?: string; min?: number }) {
  const { name, label, hint, min = 0 } = props;
  return (
    <label className="block text-sm font-medium">
      {label}
      <input
        name={name}
        type="number"
        inputMode="numeric"
        min={min}
        step={1}
        required
        aria-describedby={hint && `${name}-hint`}
        className="field mt-1"
      />
      {hint && (
        <span id={`${name}-hint`} className="mt-1 block font-normal text-slate-600">
          {hint}
        </span>
      )}
    </label>
  );
}

export function ReasonField({ label, hint }: { label: string; hint?: string }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <textarea
        name="reason"
        required
        maxLength={500}
        rows={3}
        aria-describedby={hint && 'reason-hint'}
        className="field mt-1"
      />
      {hint && (
        <span id="reason-hint" className="mt-1 block font-normal text-slate-600">
          {hint}
        </span>
      )}
    </label>
  );
}

export function TankField({ tanks, chosen }: { tanks: TankResponse[]; chosen?: string }) {
  return (
    <label className="block text-sm font-medium">
      Tank
      <select name="tankId" required defaultValue={chosen ?? ''} className="field mt-1">
        <option value="" disabled>
          Choose a tank
        </option>
        {tanks.map((tank) => (
          <option key={tank.id} value={tank.id}>
            {tank.code}, {tank.product}
          </option>
        ))}
      </select>
    </label>
  );
}

/** When something happened, which is not always when it is typed in. */
export function WhenFields({ today }: { today: string }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium">When did it happen?</legend>
      <p className="text-sm text-slate-600">
        The time it happened, not the time now. Lagos time. The system records the time of entry by
        itself.
      </p>
      <div className="mt-2 grid gap-4 sm:grid-cols-2">
        <DateField name="date" label="Date" required max={today} defaultValue={today} />
        <label className="text-sm font-medium">
          Time
          <input type="time" name="time" required className="field mt-1" />
        </label>
      </div>
    </fieldset>
  );
}
