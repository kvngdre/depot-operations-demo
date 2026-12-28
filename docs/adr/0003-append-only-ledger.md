# 0003: Append-only stock ledger

**Status:** accepted

## Context

Every change in stock must be explainable, and two trucks loading at once must not overdraw a tank.

## Decision

- `stock_movements` holds signed whole litres. Rows are only ever added.
- Book stock is the sum of a tank's movements. No balance is stored.
- Every stock write locks the tank row first, then reads the sum. Concurrent writes to one tank therefore queue, and each sees the true total.
- A reconciliation period runs from one dip to the next, and opens at the previous measured volume.
- Closing a variance adds a `RECONCILIATION` movement equal to it, which brings book stock back to the dip.

## Late closing

Admin may close a variance after later movements have been recorded. The correction then falls inside a later period. It is linked to the reconciliation it corrects and left out of the later period's adjustments, because that period already opened at the measured volume. Counting it again would double it.

## Consequences

- A balance can never disagree with its history, because it is calculated from it.
- The sum gets slower as a tank's history grows. An index covers it, and a real system would add periodic balance snapshots.
- Until a flagged variance is closed, book stock still includes the error. An open shortage is therefore held back from available stock.

Late entries, wrong receipts and wrong dips are covered in [0007](0007-reconciliation.md).
