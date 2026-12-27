'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { callApi } from '@/lib/api';
import type { OrderDetail } from '@/lib/api-types';
import type { OrderAction } from '@/lib/order-actions';
import { explainFailure } from '@/lib/refusals';
import type { Result } from '@/lib/use-submit';

/** What each button calls, and what to say when it worked. */
const REQUESTS: Record<
  OrderAction,
  { path: (id: { order: string; visit: string }) => string; done: string }
> = {
  'confirm-payment': {
    path: ({ order }) => `/orders/${order}/confirm-payment`,
    done: 'Payment confirmed.',
  },
  approve: { path: ({ order }) => `/orders/${order}/approve`, done: 'Order approved.' },
  schedule: { path: () => '/visits', done: 'Truck booked.' },
  arrive: { path: ({ visit }) => `/visits/${visit}/arrive`, done: 'Arrival recorded.' },
  'start-loading': {
    path: ({ visit }) => `/visits/${visit}/start-loading`,
    done: 'Loading started. The stock is reserved.',
  },
  'record-loading': {
    path: ({ visit }) => `/visits/${visit}/record-loading`,
    done: 'Load recorded. The stock has been reduced.',
  },
  dispatch: { path: ({ visit }) => `/visits/${visit}/dispatch`, done: 'Truck dispatched.' },
  'cancel-visit': {
    path: ({ visit }) => `/visits/${visit}/cancel`,
    done: 'Truck booking cancelled. The order needs a new truck.',
  },
  'cancel-order': { path: ({ order }) => `/orders/${order}/cancel`, done: 'Order cancelled.' },
};
const UUID = /^[0-9a-f-]{36}$/i;

export async function runOrderAction(_: Result, form: FormData): Promise<Result> {
  const text = (name: string) => String(form.get(name) ?? '');
  const action = text('action') as OrderAction;
  const ids = { order: text('orderId'), visit: text('visitId') };
  // The ids become part of an address, so anything else is refused.
  if (!Object.hasOwn(REQUESTS, action) || !Object.values(ids).every((id) => !id || UUID.test(id))) {
    return { ok: false, message: 'This action is not valid.' };
  }

  const { path, done } = REQUESTS[action];
  const response = await callApi(path(ids), { method: 'POST', body: bodyOf(action, text) }).catch(
    () => undefined,
  );
  if (response?.status === 401) redirect('/login');
  // Whatever happened, show the order as it is now. A refusal often means that it has changed.
  revalidatePath('/', 'layout');
  if (!response?.ok) return { ok: false, message: await explainFailure(response) };
  return { ok: true, message: done };
}

function bodyOf(action: OrderAction, text: (name: string) => string): object {
  if (action === 'record-loading') return { loadedLitres: Number(text('loadedLitres')) };
  if (action !== 'schedule') return {};
  return {
    orderId: text('orderId'),
    truckId: text('truckId'),
    bayId: text('bayId'),
    tankId: text('tankId'),
    // The form asks for Lagos time, which is UTC+1 all year.
    slotStart: `${text('date')}T${text('time')}:00+01:00`,
  };
}

export async function placeOrder(_: Result, form: FormData): Promise<Result> {
  const response = await callApi('/orders', {
    method: 'POST',
    body: {
      productId: form.get('productId'),
      volumeLitres: Number(form.get('volumeLitres')),
      requestId: form.get('requestId'),
    },
  }).catch(() => undefined);
  if (response?.status === 401) redirect('/login');
  if (!response?.ok) return { ok: false, message: await explainFailure(response) };
  const order = (await response.json()) as OrderDetail;
  redirect(`/orders/${order.id}`);
}
