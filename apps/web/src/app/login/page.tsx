import type { Metadata } from 'next';
import { LoginForms } from './login-forms';

export const metadata: Metadata = { title: 'Sign in' };

export default function LoginPage() {
  return (
    <main className="mx-auto max-w-xl px-4 py-10 sm:py-16">
      <h1 className="text-3xl font-semibold tracking-tight">Depot Operations Demo</h1>
      <p className="mt-3 text-slate-700">
        Truck scheduling, loading and stock reconciliation for a petroleum depot.
      </p>
      <LoginForms />
    </main>
  );
}
