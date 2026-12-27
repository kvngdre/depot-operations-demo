'use client';

import { ResultMessage } from '@/components/result-message';
import type { ProductResponse } from '@/lib/api-types';
import { useSubmit } from '@/lib/use-submit';
import { placeOrder } from '../actions';

export function PlaceOrderForm(props: {
  products: ProductResponse[];
  /** Lets the API recognise this form if it is sent twice, for example after a lost connection. */
  requestId: string;
}) {
  const { result, pending, message, form } = useSubmit(placeOrder);
  return (
    <form {...form} aria-label="Place an order" className="card mt-6 space-y-5 p-4 sm:p-6">
      <input type="hidden" name="requestId" value={props.requestId} />
      <label className="block text-sm font-medium">
        Product
        <select name="productId" required defaultValue="" className="field mt-1">
          <option value="" disabled>
            Choose a product
          </option>
          {props.products.map((product) => (
            <option key={product.id} value={product.id}>
              {product.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium">
        Volume in litres
        <input
          name="volumeLitres"
          type="number"
          inputMode="numeric"
          min={1}
          step={1}
          required
          aria-describedby="volume-hint"
          className="field mt-1"
        />
      </label>
      <p id="volume-hint" className="-mt-3 text-sm text-slate-600">
        Whole litres, for example 33000.
      </p>
      <ResultMessage result={result} pending={pending} ref={message} />
      <button disabled={pending} className="button-primary w-full sm:w-auto">
        {pending ? 'Placing order…' : 'Place order'}
      </button>
    </form>
  );
}
