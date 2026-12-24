# Directive #034 — Financial operational-equivalence and readiness report

Date: 2026-12-24  
Repository: `veganfarmmovement/Welfare`  
Scope: isolated backend branch only. No hosted DDL, financial record writes, deployments, payment initiation, main merge or changes to the separate frontend branch.

## Executive decision

**NOT PRODUCTION READY.** Source-level financial UI integration has progressed and isolated PostgreSQL/HTTP tests passed on the preceding certified revision. Hosted schema comparison and actual Supabase Edge gateway certification are blocked because the authorized Supabase connection does not expose the Welfare project. The backend branch must not be merged or deployed.

## Branch evidence

- Backend branch before Directive #034: `41069e4bb11df48020b4b314290f119429a18dd8`.
- Production baseline: `77b5325f5b192d2a4a502c9d32c808dfeba3e5c1`.
- Independent frontend branch was not changed by this directive.

## Workstream A — Founder financial UI / API

Updated `assets/veganfarm-founder-admin.js`:
- Removed the unsupported “Return to pending” control.
- Pending donations now expose only Verify and Reject.
- Verified donations expose a Founder reversal action, with explicit confirmation and server-side insufficiency protection.
- Rejected/reversed records expose no further financial status action.
- Donation action handler maps only verified/rejected/reversed; unknown actions fail closed.
- Expense review remains on the atomic `expense_review` API for approve/reject; the UI does not offer a Paid state.

The Edge Function's `donation_review` and `expense_review` actions call the single atomic RPC adapter. It hashes the presented Founder session and passes the hash to the database RPC; the database remains responsible for validating the Founder session and enforcing the transaction.

Regression assertions were added to `scripts/test-financial-edge-api.mjs` to reject the legacy pending action and require the verified-only reversal control.

**Still outstanding:** a repository-wide proof that no other legacy operational page, old inline bundle, service or SQL grant can mutate donation/expense statuses directly. The monolithic `index.html` contains legacy sample-only Founder functions and a direct public donation *submission* insert. Submission is not a status mutation, but the old sample review functions must not be mistaken for the live secure Founder console. Full frontend-branch reconciliation is not performed because that branch was explicitly excluded.

## Workstream B — Hosted schema compatibility

**Blocked — exact access evidence:**
- Supabase `list_projects` returned only `Veganfarm Health` and `Veganfarm Health QA`.
- Neither returned project is Welfare.
- A single read-only `get_project` attempt for supplied Welfare ref `isijlklxfdqhrlpjxadj` returned permission denied.
- No further denied lookups were repeated.
- No Health or Health QA project was queried for schema, migrations, data, functions or policies.

Therefore hosted columns, constraints, indexes, triggers, functions, RLS policies, grants, migration history and financial records remain **unverified**. The historical repository migration reconciliation and disposable PostgreSQL certification from Directive #033 remain valid isolated evidence only; they are not a substitute for hosted-schema equivalence.

**Required recovery:** an organization/project administrator must authorize the connected Supabase integration for the existing Welfare project `isijlklxfdqhrlpjxadj` with read-only project/database inspection access. Do not provide passwords, OTPs, service-role keys or access tokens in chat. Once the project appears in the authorized project list, perform read-only catalog/schema comparison. Do not apply migrations.

## Workstream C — Deno / Supabase Edge runtime

**Not certified.** Source is a Deno Edge Function using `Deno.serve`, environment variables `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, and Supabase JS RPC calls. Existing passing workflow uses a Node localhost HTTP harness that imports the production financial adapter and calls real disposable PostgreSQL RPCs. That proves the adapter and database behavior, but not the deployed Supabase gateway, Deno isolate, JWT gateway policy, Edge environment variables, PostgREST service-role invocation or hosted network failure behavior.

No Edge Function was deployed or invoked against hosted Welfare. No production credentials were obtained or used.

## Workstream D — payout reference and settlement evidence

The previous isolated suite verifies duplicate payout-reference protection for references recorded on synthetic expense rows, including normalization/case/whitespace variants. This does not prove that a real settlement reference is captured for every payout or that bank settlement occurred.

No hosted payout-reference schema or operational settlement workflow can be confirmed. Do not mark an expense as paid based only on Founder approval. Keep approval and actual payment settlement as separate states until a properly authorized, evidenced settlement workflow exists. Historical rows were not rewritten.

## Workstream E — combined testing

The latest previous fully successful backend certification was workflow `51534807112` on commit `32e4fbb5320167370689af666f1012da5a83a816`:
- disposable PostgreSQL migration/security/financial stages: success;
- concurrent donation approval: success;
- concurrent expense integrity and rollback: success;
- historical row-change + Founder decision audit assertions: success;
- duplicate payout-reference integrity: success;
- Founder atomic API contract tests: 10 passed, 0 failed;
- localhost HTTP integration through real PostgreSQL RPCs: 23 assertions passed;
- original 80/20 donor submission formula: 2 passed, 0 failed;
- frontend logout Node test: success.

These results predate the latest Directive #034 Founder UI change. The new workflow is triggered by that change and must be checked on the exact current HEAD before treating the UI regression assertions as passed.

## Files changed in Directive #034

- `assets/veganfarm-founder-admin.js` — Founder donation controls aligned to atomic statuses; reversal control added.
- `scripts/test-financial-edge-api.mjs` — regression checks for unsupported pending action and verified-only reversal.

## Acceptance matrix

| Requirement | Status |
|---|---|
| Remove unsupported Return to pending from reviewed Founder UI | Implemented; latest branch workflow pending verification |
| Founder donation verify/reject/reverse through atomic API | Implemented in reviewed console; isolated regression test pending latest run |
| Expense approve/reject through atomic API | Implemented in prior certified Edge adapter |
| No direct mutation path anywhere in all live clients | Not established; full frontend integration branch review outstanding |
| Concurrent approvals preserve available balances | Passed in disposable PostgreSQL |
| Reversal cannot make available balance negative | Passed in disposable PostgreSQL |
| Duplicate payout references rejected | Passed for recorded synthetic references |
| Historical audit and public feed behavior | Passed in disposable PostgreSQL |
| Hosted Welfare schema compatibility | Blocked: project absent from authorized Supabase list |
| Actual Deno/Supabase Edge gateway runtime | Not tested |
| Actual settlement evidence and payout capture | Not implemented/certified |
| Production main unchanged | Verified at last ref check before latest backend-only commits; must remain unchanged |

## Production readiness decision

**NO-GO.** Do not merge, deploy, apply migrations, enable financial actions on hosted Welfare, or mark operational equivalence complete.

Release can be reconsidered only after:
1. Welfare project read-only Supabase authorization is restored and hosted schema reconciliation passes.
2. Actual Deno Edge runtime / PostgREST tests run against an authorized isolated Welfare-compatible environment.
3. The complete live frontend integration is reviewed and all direct status mutations are removed or blocked server-side.
4. Payout-reference capture, independent settlement evidence and expense paid-state semantics are implemented and tested.
5. Combined backend/frontend regression runs pass on the exact integration commit.
6. Founder separately authorizes hosted changes and production deployment.

## Change-control statement

No production main merge, hosted Supabase modification, payment, payment-recipient change, Android publishing, paid service or Veganfarm Health change was performed during this directive.
