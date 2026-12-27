import { orderStatus, visitStatus } from '../db/schema';
import { ORDER_TRANSITIONS, requireTransition, VISIT_TRANSITIONS } from './transitions';

// Written out again here, so changing a rule by accident fails a test.
const ORDER = [
  'PENDING_PAYMENT>PAID',
  'PENDING_PAYMENT>CANCELLED',
  'PAID>APPROVED',
  'PAID>CANCELLED',
  'APPROVED>SCHEDULED',
  'APPROVED>CANCELLED',
  'SCHEDULED>FULFILLED',
  'SCHEDULED>APPROVED',
  'SCHEDULED>CANCELLED',
];
const VISIT = [
  'SCHEDULED>ARRIVED',
  'ARRIVED>LOADING',
  'LOADING>LOADED',
  'LOADED>DISPATCHED',
  'SCHEDULED>CANCELLED',
  'ARRIVED>CANCELLED',
];

const pairs = (statuses: readonly string[]) =>
  statuses.flatMap((from) => statuses.map((to) => [from, to] as const));

describe.each([
  ['order', ORDER_TRANSITIONS, orderStatus.enumValues, ORDER],
  ['visit', VISIT_TRANSITIONS, visitStatus.enumValues, VISIT],
] as const)('%s status', (subject, rules, statuses, allowed) => {
  it.each(pairs(statuses))('%s to %s follows the rules', (from, to) => {
    const attempt = () =>
      requireTransition(subject, rules as Record<string, readonly string[]>, from, to);
    if (allowed.includes(`${from}>${to}`)) expect(attempt).not.toThrow();
    else expect(attempt).toThrow(`This ${subject} is ${from} and cannot be ${to}`);
  });
});
