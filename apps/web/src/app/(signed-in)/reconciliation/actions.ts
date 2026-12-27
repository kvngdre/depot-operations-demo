'use server';

import { redirect } from 'next/navigation';
import type { ReconciliationDetail } from '@/lib/api-types';
import { send, UUID } from '@/lib/send';
import type { Result } from '@/lib/use-submit';

const INVALID: Result = { ok: false, message: 'This action is not valid.' };

export async function recordDip(_: Result, form: FormData): Promise<Result> {
  const body = {
    tankId: form.get('tankId'),
    measuredLitres: Number(form.get('measuredLitres')),
  };
  const sent = await send('/reconciliations', body, 'tank');
  if (!sent.ok) return sent;
  const { id } = (await sent.response.json()) as ReconciliationDetail;
  redirect(`/reconciliation/${id}`);
}

export async function closeVariance(_: Result, form: FormData): Promise<Result> {
  const id = String(form.get('id'));
  if (!UUID.test(id)) return INVALID;
  const body = { reason: form.get('reason') };
  const sent = await send(`/reconciliations/${id}/close`, body, 'reading');
  return sent.ok ? { ok: true, message: 'Variance closed. Stock now matches the dip.' } : sent;
}

export async function replaceDip(_: Result, form: FormData): Promise<Result> {
  const id = String(form.get('id'));
  if (!UUID.test(id)) return INVALID;
  const body = {
    measuredLitres: Number(form.get('measuredLitres')),
    reason: form.get('reason'),
  };
  const sent = await send(`/reconciliations/${id}/replace`, body, 'reading');
  if (!sent.ok) return sent;
  const replacement = (await sent.response.json()) as ReconciliationDetail;
  redirect(`/reconciliation/${replacement.id}`);
}
