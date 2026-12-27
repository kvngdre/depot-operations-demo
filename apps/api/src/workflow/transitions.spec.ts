import { RuleViolation } from '../common/api-error';
import { orderStatus, visitStatus } from '../db/schema';
import { requireOrderTransition, requireVisitTransition } from './transitions';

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
  ['order', requireOrderTransition, orderStatus.enumValues, ORDER],
  ['visit', requireVisitTransition, visitStatus.enumValues, VISIT],
] as const)('%s status', (_, check, statuses, allowed) => {
  it.each(pairs(statuses))('%s to %s follows the rules', (from, to) => {
    const attempt = () => (check as (from: string, to: string) => void)(from, to);
    if (allowed.includes(`${from}>${to}`)) expect(attempt).not.toThrow();
    else expect(attempt).toThrow(RuleViolation);
  });
});

it('explains a refusal in plain words', () => {
  expect(() => requireOrderTransition('PENDING_PAYMENT', 'APPROVED')).toThrow(
    'This order is still waiting for payment, so it cannot be approved.',
  );
  expect(() => requireVisitTransition('LOADING', 'CANCELLED')).toThrow(
    'The truck is already loading, so this can no longer be cancelled.',
  );
});
