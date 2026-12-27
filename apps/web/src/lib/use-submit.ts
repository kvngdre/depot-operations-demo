'use client';

import { type FormEvent, startTransition, useActionState, useEffect, useRef } from 'react';

export interface Result {
  ok?: boolean;
  message?: string;
}

/**
 * Sends a form to the server once. Until the answer arrives and the page has been refreshed,
 * `pending` is true and further submissions are ignored.
 */
export function useSubmit(action: (state: Result, form: FormData) => Promise<Result>) {
  const [result, run, pending] = useActionState(action, {});
  // Blocks a second click that lands before React has disabled the button.
  const sending = useRef(false);
  const message = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!pending) sending.current = false;
  }, [pending]);
  // The button that was pressed may be gone, so move keyboard and screen reader users here.
  useEffect(() => {
    if (result.message) message.current?.focus();
  }, [result]);

  /** Used instead of React's own handling, which empties the fields even after a refusal. */
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending.current) return;
    sending.current = true;
    const form = new FormData(event.currentTarget);
    startTransition(() => run(form));
  };
  return { result, pending, message, form: { action: run, onSubmit } };
}
