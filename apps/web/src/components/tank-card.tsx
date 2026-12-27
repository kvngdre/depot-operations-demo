import type { RunningVariance, TankResponse } from '@/lib/api-types';
import { formatLitres } from '@/lib/format';
import { shortCount, Variance } from './variance';

export function TankCard({ tank, running }: { tank: TankResponse; running?: RunningVariance }) {
  const { bookLitres, capacityLitres, reservedLitres, shortageLitres, availableLitres } = tank;
  const percent = Math.round((bookLitres / capacityLitres) * 100);
  return (
    <li className="card p-4">
      <h3 className="font-semibold">
        {tank.code} <span className="font-normal text-slate-700">{tank.product}</span>
        {!tank.active && <span className="font-normal text-slate-700"> (not in use)</span>}
      </h3>
      <p className="mt-1">
        <span className="text-xl font-semibold tabular-nums">{formatLitres(availableLitres)}</span>{' '}
        available
      </p>
      <div aria-hidden="true" className="mt-3 h-3 overflow-hidden rounded-full bg-slate-200">
        <div
          className="h-full rounded-full bg-sky-800"
          style={{ width: `${Math.min(Math.max(percent, 0), 100)}%` }}
        />
      </div>
      <p className="mt-1 text-sm text-slate-700">
        {percent}% full: {bookLitres.toLocaleString('en-GB')} of {formatLitres(capacityLitres)} on
        record
      </p>
      {reservedLitres > 0 && (
        <p className="mt-1 text-sm text-slate-700">
          {formatLitres(reservedLitres)} reserved for trucks loading now
        </p>
      )}
      {shortageLitres > 0 && (
        <p className="mt-1 text-sm font-medium text-red-900">
          {formatLitres(shortageLitres)} missing, waiting for Admin
        </p>
      )}
      {running && (
        <div className="mt-3 border-t border-slate-200 pt-3 text-sm">
          <p className="text-slate-700">Running variance</p>
          <Variance litres={running.totalLitres} />
          <p className="mt-1 text-slate-700">{shortCount(running)}</p>
        </div>
      )}
    </li>
  );
}
