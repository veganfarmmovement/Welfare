# Directive #036 — Financial settlement completion, frontend integration and production readiness

**Decision: ENGINEERING IMPLEMENTATION + ISOLATED CERTIFICATION PASSED; PRODUCTION NO-GO.**

Date: 2026-12-24  
Repository: `veganfarmmovement/Welfare`  
Integration branch: `welfare-directive-036-integration`  
No production merge, deployment, hosted migration, hosted financial-record write, or real payment was performed.

## 1. Starting refs and final refs

| Branch | Directive #036 starting HEAD | Final checked HEAD |
|---|---|---|
| `welfare-backend-hardening-01` | `4d50519a64af35611cb41015f19fd03652aa9b0e` | `4d50519a64af35611cb41015f19fd03652aa9b0e` |
| `welfare-development-sprint-01` | `6aabc8b4fc98a294c6072279b7d978be830358f1` | `6aabc8b4fc98a294c6072279b7d978be830358f1` |
| `main` | `77b5325f5b192d2a4a502c9d32c808dfeba3e5c1` | `77b5325f5b192d2a4a502c9d32c808dfeba3e5c1` |
| `welfare-directive-036-integration` | Created from backend HEAD above | Tested implementation HEAD: `b183ed06a3915b75dd4e3563c1204000c1042f21`; subsequent commits update this report and artifact links only. |

The backend and frontend source branches and production main were not modified. The dedicated integration branch contains the isolated implementation.

### Implementation commit range

[Review all Directive #036 commits and changed files](https://github.com/veganfarmmovement/Welfare/compare/4d50519a64af35611cb41015f19fd03652aa9b0e...b183ed06a3915b75dd4e3563c1204000c1042f21)

Principal implementation commits:

- `b682ccedd44c051743f5d48b6a2155ecd73d64aa` — settlement lifecycle schema, RPCs, private bucket.
- `4c0e9459e5d468257dd90286f75eb8e171f5066d` — balance calculations include approved, processing and paid obligations.
- `2d0870593db5c27598e69b9ab6042df5062c4f9d` — Founder Edge settlement start/upload/verify/fail actions.
- `77fbe3ea747b200886112479ba075d038d9c0ac0` — Founder settlement dashboard.
- `ced9d1923f7fff42ba95fcd5690d2e718c294c43` — legacy donation and expense status actions routed to atomic Founder API.
- `39434ca934a294edcbda125abb298725847c7e53` — compatible frontend appeal detail-route fix.
- `f97425583aefc38c863fd93e36902b1cb4733c60` — PostgreSQL settlement lifecycle and private-storage tests.
- `5f614d604dbb73368f03dab05270ddc60e3efb48` — concurrent settlement idempotency and rollback tests.
- `235cb14498c4086de15143b48a0729353418def2` — Founder dashboard browser acceptance.
- `dfe2af950c6ad9b04f527dc0c83d95ce632b4549` — bounded upstream request timeouts.
- `94b24981755319b6e2655708a5c17ebdf09baf39` — evidence uploader session identity.
- Final tested integration HEAD: `b183ed06a3915b75dd4e3563c1204000c1042f21`.

## 2. Frontend branch reconciliation and mutation inventory

The frontend branch comparison against the backend branch shows **5 commits ahead and 54 commits behind**. A wholesale merge would reintroduce older backend and Founder Edge code, including direct service-role donation/expense status updates.

The integration branch therefore selectively incorporated the compatible presentation/navigation change in `assets/veganfarm-luxury-cinematic.js`, the appeal back-navigation browser regression, and the corresponding preview workflow path. The old frontend Edge Function was not merged.

### Integrated financial mutation paths

| Path | Result |
|---|---|
| Public donation submission | Preserved; inserts pending submissions only |
| Public expense submission | Preserved; creates pending records only |
| Legacy `index.html` donation verification/rejection | Routed through authenticated atomic Founder Edge API |
| Legacy `index.html` expense approval/rejection | Routed through authenticated atomic Founder Edge API |
| Legacy donor visibility preference | Remains a separate non-financial `show_name` update |
| Founder console donation review/reversal | Atomic RPC adapter |
| Founder console expense approval/rejection/reversal | Atomic RPC adapter |
| Founder settlement processing/upload/verify/fail | New settlement RPCs through Founder Edge Function |
| Database direct status updates | Rejected by Directive #035 status guard when that candidate migration is applied |

The only remaining direct donation update in the integrated legacy page is the non-financial donor visibility preference. The integrated backend Edge Function routes financial status decisions through RPCs. The separate frontend branch's old Edge Function remains untouched and must not be merged unchanged.

## 3. Financial state-transition diagram

```mermaid
flowchart TD
  P[Pending approval] -->|Founder approves| A[Approved / unpaid]
  P -->|Founder rejects| R[Rejected]
  A -->|Start idempotent attempt| X[Processing]
  A -->|Historically supported reversal| V[Reversed]
  X -->|Evidence + unique reference + checksum verified| D[Paid / settled]
  X -->|Payment failure recorded| F[Failed]
  F -->|Fresh balance check + new idempotency key| X
```

Paid expenses cannot be reversed by the historical approval-reversal RPC. No payment initiation or bank transfer endpoint exists. A Founder approval only reserves funds; it never proves payment.

## 4. Settlement architecture

Migrations added on the integration branch:

- `supabase/migrations/20261226120000_expense_settlement_lifecycle.sql`
- `supabase/migrations/20261226130000_settlement_balance_integration.sql`

### Data model

- `payout_settlement_attempts`: one row per attempt; stores status, attempt number, idempotency key, normalized reference, evidence path/checksum/type/size, uploader session fingerprint, verifier role/session fingerprint and timestamps.
- `payout_settlement_events`: append-only event history for processing, evidence attachment, settlement, failure and retry.
- Existing `expenses` rows and historical audit rows are preserved. Existing paid expense records are not fabricated into new evidence-backed attempts.

### Atomic lifecycle

1. Start: only approved or failed expenses can enter processing. A unique idempotency key and transaction-level advisory lock prevent duplicate concurrent starts. One active processing attempt per expense is enforced.
2. Evidence: Founder session required; attempt must be processing and have no evidence. Evidence is stored in the private bucket at a path bound to expense ID, attempt ID and SHA-256.
3. Verify: the Edge Function downloads the private object, recomputes SHA-256, and passes the checksum, actual payout reference and Founder session hash to the atomic verification RPC. The RPC enforces normalized reference uniqueness and atomically changes both attempt and expense to paid.
4. Failure: records a reason and immutable event, changes the expense to failed, and releases its balance reservation.
5. Retry: requires a new idempotency key and a fresh available-balance check. A failed retry cannot create a processing attempt when funds are insufficient.

The reference normalizer trims and removes whitespace and folds to lowercase. Unique indexes cover normalized settlement references and paid expense references. The application does not initiate a transfer, so it cannot prevent a duplicate bank transfer made externally; it prevents duplicate in-app processing requests and duplicate settlement records/references.

### Balance and 80/20 policy

The updated atomic donation reversal and expense approval functions count approved, processing and paid expenses as committed obligations. Failed payments release their reservation. A retry rechecks available funds.

The existing 80/20 donation calculation remains unchanged: project allocation is represented by the existing donation amount, and the 20% operating allocation remains separate. Dashboard metrics are computed by the Founder-only `vf_founder_settlement_dashboard` RPC. It returns a snapshot timestamp; submitted donation totals include pending submissions, while only verified donation amounts count toward available funds.

## 5. Private storage and evidence security

Bucket: `expense-settlement-evidence`

- Private bucket, 5 MB limit, allowed MIME types PDF/JPEG/PNG.
- Edge handler checks extension, MIME, magic bytes and size.
- SHA-256 is calculated before upload and recomputed after downloading the private object before settlement.
- Upload uses `upsert: false`; the database accepts evidence only once per attempt.
- Evidence path is tied to the expense and attempt; uploader Founder role and session hash are stored.
- Anonymous and authenticated Team roles have no read or upload policy for this bucket. Existing storage policies inspected in the repository are bucket-specific and do not grant this new bucket access.
- No public evidence URL is created. Founder document access is issued only after session validation, with a 60-second signed URL.

**Storage verification limitation:** disposable PostgreSQL tests exercise the Storage metadata table and RLS policies, and the Deno test runs the actual Edge handler against a local Storage HTTP stub. The Supabase Storage service itself was not started in this CI workflow. This is not equivalent to a full local Supabase Storage integration test.

**Revocation limitation:** Supabase signed URLs cannot be individually revoked after issuance; they remain usable until expiry. The short 60-second lifetime limits this exposure. A revoked Founder session cannot obtain a new URL.

**Identity limitation:** the current Founder gate is a code-authenticated session, not an individual Supabase Auth user. The ledger records Founder role, uploader/verifier session hashes and timestamps, but not a named human Auth user ID.

## 6. Deno, PostgreSQL and browser certification

### Final isolated GitHub Actions run

Workflow: **`51612774462`**  
Tested HEAD: `b183ed06a3915b75dd4e3563c1204000c1042f21`  
URL: https://github.com/veganfarmmovement/Welfare/actions/runs/51612774462  
Conclusion: **success**; all job steps and cleanup completed.

Verified test groups:

- PostgreSQL 16 migration replay and existing financial regression groups.
- Concurrent donation approvals and expense integrity.
- Historical audit equivalence.
- Duplicate payout-reference integrity.
- Direct financial status-write guard.
- Settlement lifecycle, evidence metadata, checksum, failure, retry, duplicate reference, insufficient balance, donation reversal safety, dashboard totals, and immutable event assertions.
- Concurrent settlement starts: same idempotency key yields one attempt; distinct concurrent keys cannot create two processing attempts; transaction rollback leaves no attempt or status change.
- Founder financial API contract tests: **10 passed, 0 failed**.
- Actual repository Deno Edge handler over HTTP: **1 test passed, 0 failed**. It exercises Founder verification, donation review, settlement start, multipart evidence validation, unsafe extension/MIME/oversized rejection, duplicate upload denial, evidence download/checksum, settlement verification, logout/revocation, expired sessions, upstream failures, request IDs and an 8-second upstream timeout.
- Node HTTP harness against actual PostgreSQL financial RPCs: **23 integration assertions passed**.
- Original donation 80/20 regression: **2 passed, 0 failed**.
- Frontend logout regression passed.

**Runtime distinction:** the Deno test executes the real repository Edge handler over HTTP, but its PostgREST and Storage endpoints are local test doubles. The 23-assertion Node HTTP integration harness invokes actual PostgreSQL RPCs; it is not a hosted Supabase gateway test and is not a full PostgREST service deployment.

### Founder dashboard browser acceptance

Preview workflow: **`51612774609`** — success, tested HEAD `b183ed06a3915b75dd4e3563c1204000c1042f21`.

- [Download isolated website preview](https://api.github.com/repos/veganfarmmovement/Welfare/actions/artifacts/17777914063/zip)
- [Download screenshots and browser evidence](https://api.github.com/repos/veganfarmmovement/Welfare/actions/artifacts/17779316320/zip)


Preview workflow: **`51612774609`**  
Tested HEAD: `b183ed06a3915b75dd4e3563c1204000c1042f21`

The settlement dashboard browser test exercises the actual Founder frontend code with a synthetic API fixture:
- Approved expense to processing.
- Evidence upload form.
- Transaction reference and paid confirmation.
- Failed payment and retry control.
- Failure reason and settlement history.
- Six authoritative metric labels.
- Mobile viewport: 390 px.
- Desktop viewport: 1440 px.
- Horizontal overflow checks at both sizes.

The general preview browser suite also runs against the isolated website build.

## 7. Hosted Welfare schema compatibility

Target: `isijlklxfdqhrlpjxadj`

Read-only project lookup returned:

`MCP error -32600: You do not have permission to perform this action`

No hosted schema comparison was possible. No Health or Health QA project was substituted.

### Administrator action required

Ask the Supabase organization Owner/Administrator to authorize the connected Supabase integration for the existing Welfare project, project ref `isijlklxfdqhrlpjxadj`, with read-only access to:
- Project metadata and database health.
- Schema/table/column catalogs and migration history.
- Constraints, indexes, triggers, functions and grants.
- RLS policies and Storage bucket/object metadata.
- Read-only SQL inspection.

If project-scoped OAuth permissions are available in the organization, grant only the Welfare project and the read-only database scopes needed for the comparison. Alternatively, the administrator can provide a schema-only catalog export and migration history. Do not provide service-role secrets or donor personal data.

Once access is restored, compare the hosted schema against both candidate migrations and report drift. Do not apply them.

## 8. Remaining blockers and production decision

1. Hosted Welfare schema equivalence remains unverified because project access is denied.
2. Hosted Supabase gateway JWT configuration and deployed Edge Function version remain unverified.
3. Full local Supabase Storage service integration has not been run; current evidence is disposable PostgreSQL RLS plus a local HTTP Storage stub.
4. The separate frontend branch's old direct-write Edge Function remains unmodified and must not be integrated unchanged.
5. Founder identity is session-fingerprint based, not tied to a named Auth user.
6. Previously issued signed evidence URLs remain valid until their 60-second expiry, even if a Founder session is revoked.
7. Duplicate transfer execution outside this application cannot be prevented because the application does not initiate bank transfers.

**Production decision: NO-GO.** Engineering implementation and isolated CI/browser certification have passed, but hosted schema compatibility and hosted gateway/storage certification are not complete. Do not merge, deploy, apply hosted migrations, change financial records, or initiate payments. Production main remains unchanged.
