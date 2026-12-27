'use client';

import { useActionState } from 'react';
import type { UserRole } from '@/lib/api-types';
import { demoSignIn, passwordSignIn } from './actions';

const DEMO_ACCOUNTS: { role: UserRole; name: string; can: string }[] = [
  { role: 'ADMIN', name: 'Admin', can: 'Manage users, view everything' },
  { role: 'OPERATIONS', name: 'Operations', can: 'Approve orders, load trucks' },
  { role: 'FINANCE', name: 'Finance', can: 'Confirm payment, view stock' },
  { role: 'CUSTOMER', name: 'Customer', can: 'Place and track own orders' },
];

export function LoginForms() {
  const [demo, demoAction, demoPending] = useActionState(demoSignIn, {});
  const [password, passwordAction, passwordPending] = useActionState(passwordSignIn, {});
  const pending = demoPending || passwordPending;

  return (
    <>
      <form action={demoAction} className="mt-8">
        <h2 className="font-medium">Choose a demo account</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {DEMO_ACCOUNTS.map(({ role, name, can }) => (
            <button
              key={role}
              name="role"
              value={role}
              disabled={pending}
              className="rounded-lg border border-slate-300 bg-white p-4 text-left hover:border-sky-700 hover:bg-sky-50 disabled:opacity-60"
            >
              <span className="block font-semibold">{name}</span>
              <span className="mt-1 block text-sm text-slate-600">{can}</span>
            </button>
          ))}
        </div>
        <FormError message={demo.error} />
      </form>

      <details className="mt-8" open={password.error !== undefined || undefined}>
        <summary className="cursor-pointer py-2 text-sm font-medium text-sky-800">
          Sign in with email and password
        </summary>
        <form action={passwordAction} className="mt-3 space-y-4">
          <label className="block text-sm font-medium">
            Email
            <input
              name="email"
              type="email"
              autoComplete="username"
              defaultValue={password.email}
              required
              className="field mt-1"
            />
          </label>
          <label className="block text-sm font-medium">
            Password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              className="field mt-1"
            />
          </label>
          <FormError message={password.error} />
          <button disabled={pending} className="button-primary w-full">
            {passwordPending ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </details>
      <p role="status" className="sr-only">
        {pending ? 'Signing in' : ''}
      </p>
    </>
  );
}

function FormError({ message }: { message: string | undefined }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
      {message}
    </p>
  );
}
