'use client';

import type { ReactNode } from 'react';
import { ResultMessage } from '@/components/result-message';
import type { BayResponse, OrderDetail, TankResponse, TruckResponse } from '@/lib/api-types';
import { formatLitres } from '@/lib/format';
import type { OrderAction } from '@/lib/order-actions';
import { useSubmit } from '@/lib/use-submit';
import { runOrderAction } from '../actions';

export interface ScheduleOptions {
  trucks: TruckResponse[];
  bays: BayResponse[];
  tanks: TankResponse[];
}
interface Props {
  actions: OrderAction[];
  order: OrderDetail;
  options: ScheduleOptions | undefined;
  /** The Lagos date, from the server, so the device's own clock and zone do not matter. */
  today: string;
}

/** Actions that need no more than a click. */
const SIMPLE: Partial<Record<OrderAction, string>> = {
  'confirm-payment': 'Confirm payment',
  approve: 'Approve order',
  arrive: 'Record arrival',
  'start-loading': 'Start loading',
  dispatch: 'Dispatch truck',
};

export function OrderActions({ actions, order, options, today }: Props) {
  // One submission for the whole panel, so no button works while another is being sent.
  const { result, pending, message, form } = useSubmit(runOrderAction);

  const fields = (action: OrderAction, children: ReactNode) => (
    <form key={action} {...form}>
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="orderId" value={order.id} />
      <input type="hidden" name="visitId" value={order.visit?.id ?? ''} />
      <fieldset disabled={pending} className="space-y-4">
        {children}
      </fieldset>
    </form>
  );

  return (
    <div className="mt-4 space-y-4">
      <ResultMessage result={result} pending={pending} ref={message} />
      <p role="status" className={pending ? 'text-slate-700' : 'sr-only'}>
        {pending ? 'Working…' : ''}
      </p>
      {actions.map((action) => {
        const label = SIMPLE[action];
        if (label) return fields(action, <button className="button-primary">{label}</button>);
        if (action === 'schedule' && options) {
          return fields(
            action,
            <ScheduleFields options={options} litres={order.volumeLitres} today={today} />,
          );
        }
        if (action === 'record-loading') {
          return fields(action, <LoadFields litres={order.volumeLitres} />);
        }
        if (action === 'cancel-visit') {
          return (
            <Confirm key={action} label="Cancel truck booking">
              <p>The order stays approved and can be given another truck.</p>
              {fields(action, <button className="button-danger">Yes, cancel the booking</button>)}
            </Confirm>
          );
        }
        if (action === 'cancel-order') {
          return (
            <Confirm key={action} label="Cancel order">
              <p>This cannot be undone.</p>
              {fields(action, <button className="button-danger">Yes, cancel the order</button>)}
            </Confirm>
          );
        }
        return null;
      })}
    </div>
  );
}

/** Asks for a second click before something that is hard to undo. */
function Confirm({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="border-t border-slate-200 pt-2">
      <summary className="cursor-pointer py-2.5 font-medium text-red-800">{label}</summary>
      <div className="space-y-3 pb-2">{children}</div>
    </details>
  );
}

function LoadFields({ litres }: { litres: number }) {
  return (
    <>
      <label className="block max-w-xs text-sm font-medium">
        Loaded volume in litres
        <input
          name="loadedLitres"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          required
          aria-describedby="load-hint"
          className="field mt-1"
        />
      </label>
      <p id="load-hint" className="-mt-2 text-sm text-slate-600">
        Must equal the ordered {formatLitres(litres)}.
      </p>
      <button className="button-primary">Record load</button>
    </>
  );
}

function ScheduleFields(props: { options: ScheduleOptions; litres: number; today: string }) {
  const { trucks, bays, tanks } = props.options;
  if (trucks.length === 0 || bays.length === 0 || tanks.length === 0) {
    return (
      <p className="text-slate-700">
        This order cannot be scheduled yet: no{' '}
        {trucks.length === 0
          ? 'truck is large enough'
          : bays.length === 0
            ? 'bay is in use'
            : 'tank holds this product'}
        .
      </p>
    );
  }
  return (
    <div className="grid gap-4 text-sm font-medium sm:grid-cols-2">
      <label>
        Date (Lagos)
        <input
          type="date"
          name="date"
          required
          min={props.today}
          defaultValue={props.today}
          className="field mt-1"
        />
      </label>
      <label>
        Start time (Lagos)
        <input
          type="time"
          name="time"
          required
          aria-describedby="slot-hint"
          className="field mt-1"
        />
        <span id="slot-hint" className="mt-1 block font-normal text-slate-600">
          Slots last one hour.
        </span>
      </label>
      <Choice name="bayId" label="Bay" items={bays.map((bay) => [bay.id, bay.code])} />
      <Choice
        name="truckId"
        label="Truck"
        hint={`Only trucks that can carry ${formatLitres(props.litres)}.`}
        items={trucks.map((truck) => [
          truck.id,
          `${truck.registration}, holds ${formatLitres(truck.capacityLitres)}`,
        ])}
      />
      <Choice
        name="tankId"
        label="Tank"
        hint="Stock is reserved when loading starts, not now."
        items={tanks.map((tank) => [
          tank.id,
          `${tank.code}, ${formatLitres(tank.availableLitres)} available`,
        ])}
      />
      <div className="sm:col-span-2">
        <button className="button-primary text-base">Book truck</button>
      </div>
    </div>
  );
}

function Choice(props: { name: string; label: string; hint?: string; items: [string, string][] }) {
  const hintId = props.hint && `${props.name}-hint`;
  return (
    <label>
      {props.label}
      <select
        name={props.name}
        required
        defaultValue=""
        aria-describedby={hintId}
        className="field mt-1"
      >
        <option value="" disabled>
          Choose
        </option>
        {props.items.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
      {props.hint && (
        <span id={hintId} className="mt-1 block font-normal text-slate-600">
          {props.hint}
        </span>
      )}
    </label>
  );
}
