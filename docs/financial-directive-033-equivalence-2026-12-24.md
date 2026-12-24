# Financial Directive #033 — isolated engineering reconciliation

Scope: `welfare-backend-hardening-01` only. Do not deploy, merge, or apply the SQL to a hosted project without a separate approval and hosted-schema comparison.

## Repository foundations reconciled

| Source | Verified historical behavior | Current isolated candidate |
|---|---|---|
| `supabase-setup.sql` | Donation states pending/verified/rejected/reversed; expense states pending/approved/rejected/reversed. Donation references unique using `lower(upi_reference)` but **not trimming whitespace**. | Both atomic RPCs allow strict forward-only transitions and reject return-to-pending; the original status constraints are not altered. |
| `supabase-phase2.sql` | `audit_row()` persists old/new row changes; `stamp_decision()` writes verifier/approver from `auth.uid()`. | The original row-change audit trigger is exercised together with the separate Founder decision event. Idempotent review emits no second decision or row update. |
| `supabase-phase3.sql` | `guard_money()` protects settled amounts, forbids reopening a reversed record and checks approved expenses against verified **project-net** donations. | Exact historical guard replayed in synthetic financial tests. Both atomic RPCs acquire financial advisory lock `(782601,1)` before row mutation. |
| `supabase-phase4.sql` | Private donations table, public donor anonymity via `show_name`, automatic `public_donation_feed` trigger on donation insert/update/delete. | Exact historical feed trigger tested; RPC no longer performs a separate non-atomic public-feed write. |
| `supabase-phase9-public-financial-transparency.sql` | Public totals include verified project-net contributions, approved expenses, operating allocation, gross receipts and record counts. | Exact historical total refresh function exercised with approval, idempotency, reversal and rollback. |
| `supabase/migrations/20261202052548_public_funding_dashboard_and_grant_donation_link.sql` | Adds optional Fund Grant allocation reference. | Donation RPC retains the existing case/grant assignment logic, without rewriting historical allocations. |
| `supabase-founder-admin-gate.sql` and gate hardening migration | Founder session checks are server-side and expire or revoke. | Edge hashes Founder session token and RPC validates the hash again; public/anon/authenticated grants revoked. |

## Original 80/20 submission algorithm

Live `index.html` donor form uses `gross=+f.get('amt')`, `amount=Math.round(gross*80)/100`, `operating_allocation=Math.round((gross-amount)*100)/100`. The public financial totals count `amount` as the project share and separately expose gross/operating sums. Executable Node tests evaluate this extracted original expression across small amounts and rounding boundaries. The RPCs preserve existing `amount`, `gross_amount` and `operating_allocation` rather than computing a new allocation.

## Executed isolated protections

- Competing approvals for the same donation produce a single Founder decision audit.
- Competing expense approvals use the same advisory lock; insufficient funds reject the losing request.
- Donation reversal is blocked when the approved expense balance would become uncovered; rejection retains the verified donation, public feed and original decision history.
- Historical row-change audit and a distinct Founder action audit are both preserved (two different entries for a successful status change).
- Settled expense records with a *recorded* `payout_reference` cannot reuse that reference with differing case/whitespace. The candidate unique index does not backfill existing records.
- The Founder Edge financial handlers call a single database RPC, with session-token hashing, UUID/status validation, safe 400/401/404/409/500/503 mapping and generated request identifiers.
- A separate localhost HTTP harness exercises the same production financial adapter through real PostgreSQL 16 RPC calls, including approval, rejection, reversal, concurrency, missing records, authorization failure, service failure and aggregate recovery. It is **not** a deployed Deno/Supabase Edge runtime.

## Critical blockers before deployment

1. **Hosted schema unverified:** all SQL and HTTP tests use disposable representative schemas. No claim of migration equivalence to the actual hosted project.
2. **Legacy direct financial mutation paths:** `index.html` contains historical client-side donation updates that do not necessarily pass through the new atomic Edge handler. These must be disabled, migrated, or protected consistently with database-level authorization before production.
3. **Front-end action mismatch:** `assets/veganfarm-founder-admin.js` still offers “Return to pending”; the strict RPC rejects this. The old Edge accepted expense `paid` although the historical database constraint did not. Atomic Edge now refuses unsupported `paid` and `pending` transitions.
4. **Duplicate payout scope:** the new unique index protects only *non-empty recorded* payout references on approved/paid expense records. No approved payout-reference capture/verification workflow exists yet, so it does **not** guarantee prevention of all duplicate real payouts.
5. **No actual Deno/PostgREST HTTP gateway certification:** a Node HTTP harness calls the actual shared financial adapter and PostgreSQL RPCs, but does not emulate deployment credentials, gateway JWT policy, Supabase network faults or hosted security.
6. **Historical donation references:** original donation unique index is case-insensitive but does not trim whitespace; normalization was tested in a synthetic fixture, not yet introduced for new operational submissions. No historical reference rewriting is permitted.
7. **Transaction guard scope:** the advisory lock only serializes paths that use these RPCs; direct legacy mutations require dedicated database-level control.
8. **Bank reconciliation:** verification is an internal Founder ledger decision, not evidence that a bank or UPI payment settled. No real money was moved.

## No-change boundaries

Production `main`, the independent frontend branch, hosted Supabase, payment recipient details, Android workflows and Veganfarm Health are untouched. All new SQL is an un-applied development candidate.
