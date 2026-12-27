'use server';

import type { MovementResponse } from '@/lib/api-types';
import { formatLitres } from '@/lib/format';
import { lagosInstant, send } from '@/lib/send';
import type { Result } from '@/lib/use-submit';

const LATE =
  'A later dip had already measured this delivery, so an equal and opposite entry was added and stock does not change.';

export async function recordReceipt(_: Result, form: FormData): Promise<Result> {
  const sent = await send(
    '/stock/receipts',
    {
      tankId: form.get('tankId'),
      litres: Number(form.get('litres')),
      reference: form.get('reference'),
      occurredAt: lagosInstant(form),
    },
    'tank',
  );
  if (!sent.ok) return sent;
  const [receipt, offset] = (await sent.response.json()) as MovementResponse[];
  const saved = `Receipt of ${formatLitres(receipt!.litres)} into ${receipt!.tank} saved.`;
  return { ok: true, message: offset ? `${saved} ${LATE}` : saved };
}

export async function recordAdjustment(_: Result, form: FormData): Promise<Result> {
  const litres = Number(form.get('litres'));
  const removed = form.get('direction') !== 'add';
  const sent = await send(
    '/stock/adjustments',
    {
      tankId: form.get('tankId'),
      litres: removed ? -litres : litres,
      reason: form.get('reason'),
      occurredAt: lagosInstant(form),
    },
    'tank',
  );
  if (!sent.ok) return sent;
  const { tank } = (await sent.response.json()) as MovementResponse;
  const what = removed ? 'taken out of' : 'added to';
  return { ok: true, message: `Adjustment saved: ${formatLitres(litres)} ${what} ${tank}.` };
}

export async function correctReceipt(_: Result, form: FormData): Promise<Result> {
  const id = Number(form.get('id'));
  if (!Number.isInteger(id)) return { ok: false, message: 'This action is not valid.' };
  const litres = Number(form.get('litres'));
  const sent = await send(
    `/stock/receipts/${id}/correct`,
    { litres, reason: form.get('reason') },
    'receipt',
  );
  if (!sent.ok) return sent;
  const written = (await sent.response.json()) as MovementResponse[];
  const late = written.some((row) => row.type === 'OFFSET');
  return {
    ok: true,
    message:
      `Receipt #${id} corrected to ${formatLitres(litres)}. The original is kept.` +
      (late ? ' A dip had already measured the true volume, so stock does not change.' : ''),
  };
}
