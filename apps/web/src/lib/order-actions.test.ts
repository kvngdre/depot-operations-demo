import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OrderStatus, UserRole, VisitStatus } from './api-types.ts';
import { actionsFor } from './order-actions.ts';

type Case = [OrderStatus, VisitStatus | undefined, Partial<Record<UserRole, string[]>>];

/** Every state an order can be in, and everything each role is offered. A role left out gets none. */
const CASES: Case[] = [
  [
    'PENDING_PAYMENT',
    undefined,
    { FINANCE: ['confirm-payment'], OPERATIONS: ['cancel-order'], CUSTOMER: ['cancel-order'] },
  ],
  ['PAID', undefined, { OPERATIONS: ['approve', 'cancel-order'], CUSTOMER: ['cancel-order'] }],
  ['APPROVED', undefined, { OPERATIONS: ['schedule', 'cancel-order'], CUSTOMER: ['cancel-order'] }],
  [
    'SCHEDULED',
    'SCHEDULED',
    { OPERATIONS: ['arrive', 'cancel-visit', 'cancel-order'], CUSTOMER: ['cancel-order'] },
  ],
  [
    'SCHEDULED',
    'ARRIVED',
    { OPERATIONS: ['start-loading', 'cancel-visit', 'cancel-order'], CUSTOMER: ['cancel-order'] },
  ],
  ['SCHEDULED', 'LOADING', { OPERATIONS: ['record-loading'] }],
  ['SCHEDULED', 'LOADED', { OPERATIONS: ['dispatch'] }],
  ['FULFILLED', 'DISPATCHED', {}],
  ['CANCELLED', undefined, {}],
];

for (const [order, visit, expected] of CASES) {
  for (const role of ['ADMIN', 'OPERATIONS', 'FINANCE', 'CUSTOMER'] as const) {
    test(`${role} on ${order}${visit ? ` with a truck ${visit}` : ''}`, () => {
      assert.deepEqual(actionsFor(role, order, visit), expected[role] ?? []);
    });
  }
}
