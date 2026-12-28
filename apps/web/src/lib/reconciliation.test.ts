import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  explainStatus,
  inWords,
  reconciliationActions,
  sumLines,
  varianceLabel,
} from './reconciliation.ts';

const EXAMPLE = {
  openingLitres: 400_000,
  receiptsLitres: 99_000,
  loadingsLitres: 133_000,
  adjustmentsLitres: -1_000,
  expectedLitres: 365_000,
  measuredLitres: 361_600,
  varianceLitres: -3_400,
  toleranceLitres: 1_500,
};

test('the sum reads from opening stock down to the dip', () => {
  assert.deepEqual(
    sumLines(EXAMPLE).map((line) => [line.label, line.amount]),
    [
      ['Opening stock', '400,000'],
      ['Add receipts', '+99,000'],
      ['Take away loadings', '−133,000'],
      ['Adjustments', '−1,000'],
      ['Expected stock', '365,000'],
      ['Measured by the dip', '361,600'],
    ],
  );
});

test('a quiet period shows zeros without a sign', () => {
  const lines = sumLines({ ...EXAMPLE, receiptsLitres: 0, loadingsLitres: 0 });
  assert.deepEqual([lines[1]!.amount, lines[2]!.amount], ['0', '0']);
});

test('a variance always has a word', () => {
  assert.deepEqual([-1, 1, 0].map(varianceLabel), ['Shortage', 'Surplus', 'No difference']);
  assert.equal(inWords(EXAMPLE), 'The dip found 3,400 litres less than the records say.');
  assert.match(inWords({ ...EXAMPLE, measuredLitres: 365_900 }), /900 litres more/);
  assert.match(inWords({ ...EXAMPLE, measuredLitres: 365_000 }), /exactly/);
});

test('the status says who has to act, and why', () => {
  const row = { toleranceLitres: 1_500, replacesId: null, closedBy: null };
  assert.match(explainStatus({ ...row, status: 'OPEN', flagged: true }), /larger than the 1,500/);
  assert.match(
    explainStatus({ ...row, status: 'OPEN', flagged: false }),
    /replaced an earlier one/,
  );
  assert.match(explainStatus({ ...row, status: 'CLOSED', flagged: false }), /^Closed by itself/);
  assert.match(
    explainStatus({ ...row, status: 'CLOSED', flagged: true, closedBy: 'Ada' }),
    /^Approved by Ada/,
  );
});

test('only Admin closes, and only Operations replaces the latest reading', () => {
  assert.deepEqual(reconciliationActions('ADMIN', 'OPEN', true), ['close']);
  assert.deepEqual(reconciliationActions('ADMIN', 'CLOSED', true), []);
  assert.deepEqual(reconciliationActions('OPERATIONS', 'OPEN', true), ['replace']);
  assert.deepEqual(reconciliationActions('OPERATIONS', 'CLOSED', false), []);
  assert.deepEqual(reconciliationActions('OPERATIONS', 'REPLACED', true), []);
  assert.deepEqual(reconciliationActions('FINANCE', 'OPEN', true), []);
});
