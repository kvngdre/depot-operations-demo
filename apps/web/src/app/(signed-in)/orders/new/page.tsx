import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { randomUUID } from 'node:crypto';
import { Notice } from '@/components/notice';
import { getJson, requireUser } from '@/lib/api';
import type { ProductResponse } from '@/lib/api-types';
import { PlaceOrderForm } from './place-order-form';

export const metadata: Metadata = { title: 'Place an order' };

export default async function NewOrderPage() {
  if ((await requireUser()).role !== 'CUSTOMER') notFound();
  const products = (await getJson<ProductResponse[]>('/products')).filter((item) => item.active);

  return (
    <div className="max-w-xl">
      <h1 className="text-2xl font-semibold tracking-tight">Place an order</h1>
      <p className="mt-2 text-slate-700">
        One truck collects the whole order. We confirm your payment before we book it.
      </p>
      {products.length === 0 ? (
        <Notice>No products are available to order right now.</Notice>
      ) : (
        <PlaceOrderForm products={products} requestId={randomUUID()} />
      )}
    </div>
  );
}
