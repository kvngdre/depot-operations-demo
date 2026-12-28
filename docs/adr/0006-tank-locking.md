# 0006: Locking a tank before changing its stock

**Status:** accepted. Used by loadings, receipts, adjustments, dips and corrections.

## Context

Two things can go wrong when trucks share a tank. Both are races.

- **Overdrawing.** Book stock is the sum of a tank's movements ([0003](0003-append-only-ledger.md)). Two loadings recorded at the same moment could each read enough stock, and together take more than the tank holds.
- **Starting what cannot be finished.** Two trucks could both start loading when there is stock for one. The second could then neither finish nor cancel, and would block its bay.

## Decision

1. **Lock, then sum in a separate statement.** The transaction runs `SELECT ... FOR UPDATE` on the tank row. A second statement then sums its movements, and the new movement is inserted only if there is enough stock.
2. **Set `READ COMMITTED` explicitly on the transaction.** Each statement then sees everything committed before it started. The correctness of the sum depends on this, so it is not left to the server's default.
3. **Use one function for all stock writes.** Loadings, receipts, adjustments and reconciliation corrections all go through it. A write that skipped the lock would not be protected.
4. **Take locks in a fixed order:** order, visit, then tank. Transactions that take the same locks in the same order cannot deadlock each other.
5. **Reserve stock when loading starts.** Under the tank lock, available stock is the ledger total minus the ordered volumes of other visits that are `LOADING` from that tank, and minus any open shortage ([0007](0007-reconciliation.md)). If the order does not fit, loading is refused with `409` and the visit stays `ARRIVED`.
6. **Check again when the load is recorded.** Under the same lock, the load must fit within the ledger total. Adjustments and corrections cannot take reserved stock, so this is a second line of defence.

### The reservation is the visit's status

There is no reservation table. A visit already records its tank, and its order records the volume, so `LOADING` is the reservation. It ends in the same transaction that adds the stock movement, so a load is never counted twice or missed. No migration was needed.

### The final check ignores other reservations

Suppose two trucks are loading 40,000 litres each and an adjustment leaves 40,000 in the tank. If each load counted the other's reservation, both would be refused for ever. Checking the ledger alone lets one finish. The other is refused until stock arrives.

## Evidence

Each approach was tried on PostgreSQL 16, outside this codebase. Two transactions ran at once, each loading 40,000 litres from a tank holding 50,000, and each stayed open for one second. Each approach was run once. The correct result is one loading and 10,000 litres left.

| Approach                             | Isolation level   | Final stock |
| ------------------------------------ | ----------------- | ----------- |
| No lock                              | `READ COMMITTED`  | -30,000     |
| Lock, then sum in a second statement | `READ COMMITTED`  | **10,000**  |
| Lock and sum in one statement        | `READ COMMITTED`  | -30,000     |
| Lock, then sum in a second statement | `REPEATABLE READ` | -30,000     |

The last two fail even though they take the lock. PostgreSQL fixes the view of the data before the wait begins: per statement under `READ COMMITTED`, and per transaction under `REPEATABLE READ`. After waiting, the sum still misses the other loading. `REPEATABLE READ` raises no error, because the tank row was locked but never changed.

## Tests

In `apps/api/test/stock.spec.ts`:

- **Reservation:** two trucks in different bays start at the same moment, with stock for only one. One starts. The other gets `409` and stays `ARRIVED`.
- **Concurrent loads:** two trucks are loading when stock falls, and both loads are recorded at once. Exactly one succeeds, the other gets `409`, and one movement is added.
- **Proof of the lock:** a test holds the tank lock, confirms that the request waits, takes stock, then lets go. The request must see the new total. This is done for starting and for recording. Without it, the other tests could pass through lucky timing.
- **Isolation level:** the same test passes when the database defaults to `REPEATABLE READ`.

## Alternative considered

Storing a balance on the tank with a "not below zero" check would be faster, and the database would enforce the limit. But the balance could then disagree with the ledger. At this size, summing is the better choice.

## Consequences

- Stock writes to one tank happen one at a time. Different tanks do not block each other.
- Transactions that hold the lock must stay short.
- A truck that has started loading holds its stock until the load is recorded. A load that has started cannot be cancelled.
- The database does not enforce this rule. It relies on every stock write using the shared function.
