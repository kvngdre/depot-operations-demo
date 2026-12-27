# 0004: Rules enforced by the database

**Status:** accepted

## Context

Checking a rule in application code and then writing leaves a gap: two requests can both pass the check before either writes. Application code also cannot prove that history was never edited.

## Decision

The API checks rules to give clear error messages. PostgreSQL enforces the ones that must never break:

| Rule                                       | Mechanism                            |
| ------------------------------------------ | ------------------------------------ |
| No overlapping bookings for a bay or truck | Exclusion constraints on time ranges |
| One truck loading in a bay at a time       | Partial unique index                 |
| One active visit per order                 | Partial unique index                 |
| No progress without recorded payment       | Check constraint                     |
| Reconciliation figures match the formula   | Check constraints                    |
| A flagged variance needs a reason to close | Check constraint                     |
| History cannot be edited or deleted        | Permissions and triggers             |
| A period's figures never change            | Trigger                              |
| Nobody closes a dip they recorded          | Trigger                              |
| A reversal cancels one movement exactly    | Trigger and unique index             |

There are two database roles. `depot_owner` runs migrations and resets demo data. The API signs in as `depot_app`, which can only read and add audit, ledger and timeline rows.

## Consequences

- These rules hold under concurrent requests and against bugs in the API.
- Some rules live in two places. The API must translate constraint errors into useful messages.
- `TRUNCATE` does not fire the triggers, so the owner role can still reset demo data. The API role has no permission to truncate, and never receives the owner's password.
- Anyone holding the owner's password could remove history. A production system would also copy audit records to separate storage.
- Tank capacity, truck capacity and available stock depend on several tables, so the API checks those while holding row locks.
