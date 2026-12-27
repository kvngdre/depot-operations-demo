import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { DemoNotice } from '@/components/demo-notice';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Depot Operations Demo', template: '%s | Depot Operations Demo' },
  description: 'A portfolio demo of petroleum depot operations, using fictional data.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="wrap-anywhere min-h-screen bg-slate-50 text-slate-900 antialiased">
        <DemoNotice />
        {children}
      </body>
    </html>
  );
}
