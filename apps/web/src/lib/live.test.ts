import assert from 'node:assert/strict';
import { test } from 'node:test';
import { concerns, retryDelay } from './live.ts';

test('a page loads again only for changes it could show', () => {
  for (const path of ['/', '/stock', '/orders', '/orders/123']) {
    assert.ok(concerns(path, 'orders') && concerns(path, 'stock'), path);
  }
  assert.ok(concerns('/schedule', 'orders') && !concerns('/schedule', 'stock'));
  assert.ok(concerns('/reconciliation/123', 'stock') && !concerns('/reconciliation/123', 'orders'));
});

test('the audit log stays still, except when the demo data is reset', () => {
  assert.ok(!concerns('/audit', 'orders') && !concerns('/audit', 'stock'));
  assert.ok(concerns('/audit', 'everything'));
});

test('reconnecting slows down after each failure, but never beyond 30 seconds', () => {
  assert.equal(retryDelay(0, 1), 1_000);
  assert.equal(retryDelay(0, 0), 500);
  assert.equal(retryDelay(3, 1), 8_000);
  assert.equal(retryDelay(50, 1), 30_000);
});
