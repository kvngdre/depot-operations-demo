# 0007: Dips, late entries and corrections

**Status:** accepted

## Context

[0003](0003-append-only-ledger.md) sets the basics: a period runs from one dip to the next, and closing a variance adds a movement equal to it. Real depots are less tidy. Deliveries are typed in the next day, a delivery note is misread, or a dipstick is misread. None of that may change a period that someone has already looked at, and no litre may be counted twice.

## The rule behind the rest

**A dip measures what is really in the tank, so it has already counted everything that happened before it, whether or not anyone typed it in.**

Every entry therefore has two times: when it happened, and when it was entered. Neither may be in the future.

| Entered now, but happened before a dip | What the system does                                                                                                      |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Receipt                                | Saves it with an equal and opposite `OFFSET`. Stock does not change. The old period shows both beside its own figures.    |
| Adjustment                             | Refuses it. An adjustment explains a loss, and that loss is already in the dip's variance. The explanation belongs there. |

Late receipts are kept because the delivery note is a record in its own right.

**Example.** 33,000 litres arrive at 16:00. The 18:00 dip includes them, but the receipt is entered the next day. The dip shows a surplus of 33,000. The late receipt adds +33,000 and -33,000. Admin closes the variance with the reason "late receipt", which posts +33,000 once.

## Closing

- A variance within the tank's tolerance closes by itself. The tolerance used is saved with the period.
- A larger one waits for Admin and a written reason.
- Nobody may close a dip they recorded, even if their role changes later. This includes earlier readings of the same dip that were replaced.

## Correcting mistakes

Nothing is edited. The wrong entry stays, and new entries put it right.

- **Wrong receipt:** a `REVERSAL` cancels it and a new receipt holds the right figure. If a dip has happened since, an `OFFSET` balances the difference, because the dip measured the true volume all along.
- **Wrong dip:** the original is marked `REPLACED`, any correction it posted is reversed, and a new reading is added for the same moment and the same movements. The new reading always needs Admin, even within tolerance. Otherwise a shortage could be hidden by "correcting" the dip that found it.
- Only a tank's latest dip can be replaced, because later periods open at its volume.

## Protecting stock

- An open shortage is held back: available stock is the ledger total, minus reservations, minus open shortages. An open surplus is not offered until it is approved.
- Removing stock is refused if it would take what loading trucks have reserved.
- Dips are refused while a truck is loading from the tank, because the reading would mean nothing.

## What the database enforces

A trigger protects `reconciliations`, even from the owner role:

- Figures never change after the dip is recorded.
- Status only moves from `OPEN` to `CLOSED`, or from either of them to `REPLACED`. The reason can only be written while closing.
- The person who closes a period cannot have recorded any of its readings.

A second trigger checks that a reversal cancels its movement exactly. An index allows only one reversal for each movement.

## Small shortages

A tank that loses a little each day never crosses its tolerance. `GET /reconciliations/running-variance` adds up each tank's last 10 periods, including those that closed by themselves. It is for information, and no rule depends on it.

## Consequences

- A closed period shows the same figures for ever, with late entries listed beside them.
- A dip has no time to enter: it is recorded when it is taken. A reading written down and typed in later would be wrong if anything had moved in between.
- Because an event's time decides whether a dip counted it, a wrong time gives a wrong answer. The audit log keeps both times.
- One Admin is enough to approve adjustments and receipt corrections. A real depot may want two people.
- Capacity, reservations and the choice between a normal and a late receipt depend on several tables. The API checks them while holding the tank lock.
