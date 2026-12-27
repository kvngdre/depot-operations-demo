import type { ReconciliationResponse, UserRole } from './api-types';
import { formatLitres, formatSigned } from './format.ts';

type Figures = Pick<
  ReconciliationResponse,
  | 'openingLitres'
  | 'receiptsLitres'
  | 'loadingsLitres'
  | 'adjustmentsLitres'
  | 'expectedLitres'
  | 'measuredLitres'
  | 'varianceLitres'
  | 'toleranceLitres'
>;

export interface SumLine {
  label: string;
  hint: string;
  amount: string;
  /** Marks a result, which is drawn with a line above it. */
  result?: boolean;
}

/** The reconciliation as someone would work it out on paper, one step to a line. */
export function sumLines(row: Figures): SumLine[] {
  const signed = (value: number) => (value === 0 ? '0' : formatSigned(value));
  return [
    {
      label: 'Opening stock',
      hint: 'What the tank held at the previous dip',
      amount: row.openingLitres.toLocaleString('en-GB'),
    },
    {
      label: 'Add receipts',
      hint: 'Fuel delivered into the tank',
      amount: signed(row.receiptsLitres),
    },
    {
      label: 'Take away loadings',
      hint: 'Fuel loaded onto trucks',
      amount: signed(-row.loadingsLitres),
    },
    {
      label: 'Adjustments',
      hint: 'Known gains or losses, such as a spill',
      amount: signed(row.adjustmentsLitres),
    },
    {
      label: 'Expected stock',
      hint: 'What the tank should have held',
      amount: row.expectedLitres.toLocaleString('en-GB'),
      result: true,
    },
    {
      label: 'Measured by the dip',
      hint: 'What the tank really held',
      amount: row.measuredLitres.toLocaleString('en-GB'),
    },
  ];
}

/** The word that goes with a variance everywhere, beside its sign. */
export function varianceLabel(litres: number): 'Shortage' | 'Surplus' | 'No difference' {
  return litres < 0 ? 'Shortage' : litres > 0 ? 'Surplus' : 'No difference';
}

/** One sentence that says what the figures mean. */
export function inWords(row: Pick<Figures, 'expectedLitres' | 'measuredLitres'>): string {
  const difference = row.measuredLitres - row.expectedLitres;
  if (difference === 0) return 'The dip found exactly what the records say.';
  const amount = formatLitres(Math.abs(difference));
  return difference < 0
    ? `The dip found ${amount} less than the records say.`
    : `The dip found ${amount} more than the records say.`;
}

type State = Pick<
  ReconciliationResponse,
  'status' | 'flagged' | 'replacesId' | 'closedBy' | 'toleranceLitres'
>;

/** Why the period is open or closed, and what happens next. */
export function explainStatus(row: State): string {
  const allowed = formatLitres(row.toleranceLitres);
  switch (row.status) {
    case 'REPLACED':
      return 'This reading was wrong and has been replaced. It is kept for the record.';
    case 'CLOSED':
      return row.closedBy
        ? `Approved by ${row.closedBy}. Stock now matches the dip.`
        : `Closed by itself, because the difference is within the ${allowed} allowed for this tank. Stock now matches the dip.`;
    case 'OPEN':
      return row.flagged
        ? `The difference is larger than the ${allowed} allowed for this tank, so Admin must approve it and write down the reason.`
        : `The difference is within the ${allowed} allowed for this tank, but this reading replaced an earlier one, so Admin must approve it.`;
  }
}

export type ReconciliationAction = 'close' | 'replace';

/** Which forms to show. The API checks every rule again. */
export function reconciliationActions(
  role: UserRole,
  status: ReconciliationResponse['status'],
  isLatest: boolean,
): ReconciliationAction[] {
  if (role === 'ADMIN' && status === 'OPEN') return ['close'];
  if (role === 'OPERATIONS' && status !== 'REPLACED' && isLatest) return ['replace'];
  return [];
}
