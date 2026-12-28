import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="mt-3 text-slate-700">
        It may not exist, your role may not have access to it, or a reset of the demo data removed
        it.
      </p>
      <Link href="/" className="button-secondary mt-6">
        Go to home
      </Link>
    </div>
  );
}
