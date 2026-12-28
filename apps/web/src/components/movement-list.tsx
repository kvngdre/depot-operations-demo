import type { ReactNode } from 'react';
import type { ListedMovement, MovementResponse, MovementType } from '@/lib/api-types';
import { formatDateTime, formatSigned } from '@/lib/format';

const LABELS: Record<MovementType, string> = {
  OPENING: 'Opening stock',
  RECEIPT: 'Receipt',
  LOADING: 'Loaded onto a truck',
  ADJUSTMENT: 'Adjustment',
  RECONCILIATION: 'Correction to match a dip',
  REVERSAL: 'Cancels an earlier entry',
  OFFSET: 'Balances an entry that a dip had already measured',
};

type Item = MovementResponse & Partial<ListedMovement>;

export function MovementList<T extends Item>(props: {
  items: T[];
  showTank?: boolean;
  extra?: (item: T) => ReactNode;
}) {
  return (
    <ul className="divide-y divide-slate-200">
      {props.items.map((item) => {
        const about = [
          item.reference,
          item.orderReference,
          item.relatesToId && `about entry #${item.relatesToId}`,
        ].filter(Boolean);
        return (
          <li key={item.id} className="py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6">
              <p className="min-w-0 font-medium">
                {props.showTank && `${item.tank}: `}
                {LABELS[item.type]}
                {item.reversed && (
                  <span className="font-normal text-slate-700"> (cancelled later)</span>
                )}
              </p>
              <p className="font-semibold tabular-nums">{formatSigned(item.litres)} litres</p>
            </div>
            <p className="text-sm break-words text-slate-700">
              #{item.id}
              {about.length > 0 && `, ${about.join(', ')}`}
              {item.reason && <>. {item.reason}</>}
            </p>
            <p className="text-sm text-slate-600">
              Happened <time dateTime={item.occurredAt}>{formatDateTime(item.occurredAt)}</time>.
              Entered <time dateTime={item.enteredAt}>{formatDateTime(item.enteredAt)}</time> by{' '}
              {item.recordedBy}.
            </p>
            {props.extra?.(item)}
          </li>
        );
      })}
    </ul>
  );
}
