import 'server-only';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { callApi } from './api';
import { explainFailure } from './refusals';

type Sent = { ok: true; response: Response } | { ok: false; message: string };

export const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Sends one form to the API. Whatever happened, the pages are then loaded again, because a refusal
 * often means that something has changed. `thing` is what an error message calls the record.
 */
export async function send(path: string, body: object, thing: string): Promise<Sent> {
  const response = await callApi(path, { method: 'POST', body }).catch(() => undefined);
  if (response?.status === 401) redirect('/login');
  revalidatePath('/', 'layout');
  if (!response?.ok) return { ok: false, message: await explainFailure(response, thing) };
  return { ok: true, response };
}

/** The forms ask for Lagos time, which is UTC+1 all year. */
export const lagosInstant = (form: FormData) =>
  `${String(form.get('date'))}T${String(form.get('time'))}:00+01:00`;
