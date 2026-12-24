# Directive #035 — Financial system completion and runtime certification

Date: 2026-12-24  
Repository: `veganfarmmovement/Welfare`  
Scope: isolated backend branch only. No hosted schema reads succeeded, no hosted DDL or financial records were changed, no payments were initiated, and production main was not modified.

## Decision

**NOT PRODUCTION READY.** The work has identified and added a database-level guard against direct financial status updates, and a local Deno HTTP runtime test has been added. The final GitHub certification run is pending/under execution. Hosted Welfare access remains blocked. Payout-reference uniqueness exists as a candidate migration, but end-to-end settlement evidence capture/verification is not implemented and is a release blocker.

## Branches and exact refs

- Backend branch: `welfare-backend-hardening-01`
- Directive #035 engineering HEAD before final report update: `79b44367267346083a60e15f7252a19aace3b1e2`
- Production main: `77b5325f5b192d2a4a502c9d32c808dfeba3e5c1` (unchanged)
- Separate frontend branch: `welfare-development-sprint-01` at `6aabc8b4fc98a294c6072279b7d978be830358f1` (unchanged)
- Frontend branch's older Edge Function snapshot: `3844d0b00f546e0a6c68c076f58f2837a6457dbe` (contains direct service-role updates; not safe to integrate unchanged).

## Workstream A — mutation-path inventory

Repository audit identified the following operational paths:

| Location | Operation | Classification / disposition |
|---|---|---|
| `index.html` public Donate form | `donations.insert(... status: pending)` | Public donation submission only; not a status mutation |
| `index.html` expense submission | `expenses.insert(... status: pending)` | New pending expense submission; not an approval mutation |
| `index.html` legacy `decide()` wrapper | `donations.update(patch)` | Direct donation status path; now blocked by new database trigger when deployed with the guard migration |
| `index.html` legacy `verifyD()` | `donations.update({status: verified,...})` | Direct verification path; blocked by database trigger |
| `index.html` legacy `rejectD()` | Calls direct `decide()` update | Direct rejection path; blocked by database trigger |
| `index.html` legacy `apprExp()` | `expenses.update({status: approved/rejected})` | Direct expense status path; blocked by database trigger |
| `index.html` `hideName()` | Updates only `show_name` | Donor visibility preference, not financial status; retained and remains outside the status guard |
| `assets/veganfarm-founder-admin.js` | `api('donation_review')`, `api('expense_review')` | Approved Founder UI calls authenticated Edge API |
| Backend Edge Function on this branch | `reviewFounderFinancial()` -> `vf_review_donation_atomic` / `vf_review_expense_atomic` | Atomic status path; no direct donation/expense table update in the financial actions |
| Separate frontend branch Edge Function | `db.from('donations').update(...)`, `db.from('expenses').update(...)` | Legacy direct service-role paths; not safe to integrate unchanged. The new backend database guard is intended to reject these direct status changes if the guard migration is applied. |
| Atomic SQL candidate functions | Donation and expense status transitions | Intended sole permitted status-changing route |
| Payout reference candidate | Unique normalized reference index | Prevents duplicate reference on qualifying approved/paid expense rows; does not provide a full settlement evidence workflow |

Legacy sample-only browser functions in `index.html` that mutate in-memory arrays are not database mutation paths. They must not be confused with the Supabase-backed paths listed above.

### Database guard added

New candidate migration: `supabase/migrations/20261225100000_financial_status_write_guard.sql`.

- Adds BEFORE UPDATE OF status triggers on `donations` and `expenses`.
- Direct status updates are rejected unless the caller is the SECURITY DEFINER owner and the matching transaction-local marker was set inside the corresponding atomic RPC.
- The donation and expense atomic candidate RPCs set and restore the marker only around their status-changing UPDATE.
- Non-status donor visibility changes such as `show_name` are not blocked by this trigger.
- This is a candidate migration tested only in disposable CI; it has not been applied to hosted Welfare.

New disposable test: `scripts/test-financial-status-write-guard.sql`. It attempts direct service-role status changes and expects denial, then exercises atomic donation/expense approvals, checks public feed visibility synchronization, and reverses the synthetic records through the RPCs.

## Workstream B — Deno runtime

The Edge Function now exports `handleRequest(req)` and starts `Deno.serve(handleRequest)` only when executed as the main module. This permits the same production handler to be started by a local Deno HTTP test.

New test: `supabase/functions/veganfarm-founder-admin/index_test.ts`.
- Starts a real Deno HTTP server for the production handler.
- Starts a disposable local HTTP PostgREST stub.
- Exercises OPTIONS, malformed JSON, Founder verify/session issuance, a donation-review request through the atomic RPC adapter, request-ID response header, and unavailable authorization service handling.
- Uses only a synthetic local key and synthetic test data.
- Does not access a hosted Supabase gateway or database.

The GitHub workflow adds Deno setup and `deno test --allow-env --allow-net .../index_test.ts`. The actual Deno HTTP test passed. It covers OPTIONS, malformed JSON, Founder code verification and hashed session issuance, a valid donation-review request, request-ID header, expired session (401), PostgREST authorization service error (503), and a disconnected PostgREST endpoint (503). This is **local Deno Edge handler/runtime evidence**, not hosted Supabase gateway certification. It does not certify Supabase gateway JWT verification settings, hosted secrets, deployed function version, or production network behavior. Invalid gateway JWT behavior and explicit timeout behavior remain unverified.

## Workstream C — payout settlement

Existing candidate migration `20261224180000_payout_reference_candidate.sql` adds `expenses.payout_reference` and a unique normalized index for qualifying approved/paid rows. The existing synthetic SQL test checks duplicate references across two expenses with whitespace/case normalization.

**Not complete:** no UI/API path currently captures settlement evidence, no independent evidence file is validated and hashed, no settlement verifier identity/timestamp is recorded, and approval remains distinct from payment. The `expenses.status='paid'` transition is explicitly refused by the current atomic review adapter. Do not infer bank settlement from approval. This workstream remains a production blocker.

## Workstream D — hosted Welfare access

The authorized Supabase `list_projects` result continues to show only:
- `Veganfarm Health QA` — `xwydripnpvjjdywhjjag`
- `Veganfarm Health` — `fkktmbffvwyhgcbppwtv`

The target Welfare ref `isijlklxfdqhrlpjxadj` is not available in the authorized project list. A prior direct project lookup returned permission denied. No further unauthorized lookup was attempted, and neither Health project was used as a substitute.

**Exact access needed:** the Supabase organization/project owner must authorize the connected Supabase integration for the existing Welfare project with read-only project/database metadata access, including project details, table/column catalogs, migration history, policies, indexes, triggers, functions, grants and read-only SQL execution. No deploy, migration, write or service-role secret access is needed for the requested schema comparison.

### Read-only inspection procedure (once authorized)

1. Confirm `get_project(isijlklxfdqhrlpjxadj)` resolves to the Welfare project and is healthy.
2. Run `list_tables` with verbose column details for `public`, `private`, and relevant `storage` metadata.
3. Run `list_migrations` and compare hosted migration versions with repository migrations in historical order.
4. Run read-only catalog queries against `information_schema.columns`, `pg_constraint`, `pg_indexes`, `pg_trigger`, `pg_proc`, `pg_policies`, `information_schema.role_table_grants`, and `information_schema.routine_privileges`.
5. Compare the live catalog against candidate migrations and document drift without applying changes.
6. Confirm financial row counts and historical state distributions using aggregate-only SELECT queries; do not export donor personal data.



### Ready-to-run read-only schema inspection SQL

After the Welfare project is authorized, execute these statements individually through read-only SQL access (they contain SELECT only):

```sql
-- Columns and defaults
select table_schema, table_name, ordinal_position, column_name, data_type,
       is_nullable, column_default
from information_schema.columns
where table_schema in ('public','private','storage')
order by table_schema, table_name, ordinal_position;

-- Constraints and indexes
select n.nspname as schema_name, c.relname as table_name,
       con.conname, con.contype, pg_get_constraintdef(con.oid) as definition
from pg_constraint con
join pg_class c on c.oid=con.conrelid
join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','private')
order by 1,2,3;

select schemaname, tablename, indexname, indexdef
from pg_indexes
where schemaname in ('public','private')
order by 1,2,3;

-- Triggers and function definitions
select event_object_schema, event_object_table, trigger_name,
       action_timing, event_manipulation, action_statement
from information_schema.triggers
where event_object_schema in ('public','private','storage')
order by 1,2,3;

select n.nspname as schema_name, p.proname,
       pg_get_function_identity_arguments(p.oid) as arguments,
       pg_get_functiondef(p.oid) as definition
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname in ('public','private')
order by 1,2,3;

-- RLS policies and grants
select schemaname, tablename, policyname, permissive, roles,
       cmd, qual, with_check
from pg_policies
where schemaname in ('public','private')
order by 1,2,3;

select table_schema, table_name, grantee, privilege_type
from information_schema.role_table_grants
where table_schema in ('public','private','storage')
order by 1,2,3,4;

select routine_schema, routine_name, grantee, privilege_type
from information_schema.routine_privileges
where routine_schema in ('public','private')
order by 1,2,3,4;
```

## Workstream E — combined certification

Previous Directive #034 disposable PostgreSQL certification remains prior evidence and is not repeated as a new result. Directive #035 workflow adds:
- Direct-write guard migration and synthetic tests.
- Local Deno HTTP runtime test.
- Existing migration replay, concurrent donation/expense, historical audit, payout-reference, atomic API contract, PostgreSQL HTTP harness, 80/20 and logout regressions for final integration.

Final workflow ID: `51605125226`  
Final tested commit: `79b44367267346083a60e15f7252a19aace3b1e2`  
Run URL: https://github.com/veganfarmmovement/Welfare/actions/runs/51605125226  
Conclusion: **success**. All 20 workflow steps, including cleanup, completed successfully. The run includes PostgreSQL 16 disposable migration replay; project-appeal security; financial migration/atomic assertions; concurrent donation and expense checks; historical audit compatibility; duplicate payout-reference integrity; the new direct-write guard; 10 Node financial API contract tests (10 passed, 0 failed); local Deno Edge HTTP runtime (1 Deno test passed, 0 failed); 23 HTTP + actual PostgreSQL RPC integration assertions; 2 original 80/20 allocation tests (2 passed, 0 failed); and the frontend logout regression. SQL suites report their named assertion groups as passed; they do not emit a consolidated per-assertion count.

## Outstanding blockers

1. Hosted Welfare project authorization and read-only schema equivalence.
2. Hosted Supabase gateway/JWT and deployed Edge Function certification (not replaced by local Deno tests).
3. Complete payout settlement evidence upload, independent review, normalized unique reference capture, verifier identity and timestamp.
4. Safe integration/reconciliation of the separate frontend branch's legacy Edge Function and all old UI paths.
5. Successful final workflow on the exact final integration commit.

## Production decision

**NO-GO.** Do not merge, deploy, apply hosted migrations, change recipients, initiate payments, or mark Directive #035 complete. Engineering hardening and local tests are separate from production certification. Main remains unchanged. The passing final workflow proves only the disposable PostgreSQL 16 + local Deno HTTP environment; it does not close the hosted schema, deployed gateway, settlement evidence, or separate-branch integration blockers.
