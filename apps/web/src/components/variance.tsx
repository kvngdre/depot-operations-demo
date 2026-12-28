import type { ReconciliationResponse, RunningVariance } from '@/lib/api-types';
import { formatDateTime, formatLitres, formatSigned } from '@/lib/format';
import { varianceLabel } from '@/lib/reconciliation';
import Link from 'next/link';

const STYLES = {
  Shortage: 'bg-red-100 text-red-950',
  Surplus: 'bg-amber-100 text-amber-950',
  'No difference': 'bg-slate-100 text-slate-800',
};

/** A sign, a unit and a word, so the meaning never depends on colour. */
export function Variance({ litres, large }: { litres: number; large?: boolean }) {
  const label = varianceLabel(litres);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 in-[td]:justify-end">
      <span className={`font-semibold whitespace-nowrap tabular-nums ${large ? 'text-2xl' : ''}`}>
        {formatSigned(litres)} litres
      </span>
      <span
        className={`inline-block rounded-full px-3 py-0.5 text-sm font-medium ${STYLES[label]}`}
      >
        {label}
      </span>
    </span>
  );
}

/** Variances that wait for Admin. Shown first wherever stock is shown. */
export function OpenVariances({
  rows,
  canClose,
}: {
  rows: ReconciliationResponse[];
  canClose: boolean;
}) {
  if (rows.length === 0) {
    return <p className="text-slate-700">None. Every dip so far has been dealt with.</p>;
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {rows.map((row) => (
        <li
          key={row.id}
          className="relative rounded-lg border-2 border-red-800 bg-white p-4 focus-within:bg-slate-50 hover:bg-slate-50"
        >
          <p className="font-semibold">{row.tank}</p>
          <p className="mt-1">
            <Variance litres={row.varianceLitres} large />
          </p>
          <p className="mt-2 text-sm text-slate-700">
            Dipped {formatDateTime(row.dippedAt)}. Up to {formatLitres(row.toleranceLitres)} is
            allowed.
          </p>
          <Link
            href={`/reconciliation/${row.id}`}
            className="link mt-2 inline-block after:absolute after:inset-0"
          >
            {canClose ? 'Review and close' : 'See the sum'}
            <span className="sr-only"> for {row.tank}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** `Short in 10 of the last 10 periods.` */
export function shortCount({ periods, shortPeriods }: RunningVariance): string {
  if (periods === 0) return 'Not dipped yet.';
  return `Short in ${shortPeriods} of the last ${periods} ${periods === 1 ? 'period' : 'periods'}.`;
}
