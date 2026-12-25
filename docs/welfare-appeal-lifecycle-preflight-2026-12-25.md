# VEGANFARM Welfare — Appeal Lifecycle Preflight (read-only)
Date: 2026-12-25

## Scope and baseline
- Production baseline: `28395138b352a29110fc0c863ad462cf2d7243f4` (Directive #046).
- Work is isolated in `welfare-backend-appeal-lifecycle-qa`; do **not** merge this branch as a production schema release.
- No migrations, edge-function deployments, payments, financial records or hosted database have been changed.

## Repository facts verified against production source
1. `supabase/functions/veganfarm-public-applications/index.ts` serves `list_funding_dashboard`. Rescue case rows are queried with `publication in ('published','archived')`; Fund Grant rows with `status in ('approved','assistance_provided')`. Verify on a hosted database that completed grants are not inadvertently active and that archived rescues are shown only in the completed view.
2. `grant_review` allows `under_review`, `more_info_required`, `approved`, `rejected`, `assistance_provided`, `closed`, writes `status`, `admin_note`, `applicant_message`, `updated_at`, and inserts into `audit_log`. It does **not** write a dedicated `project_category` or completion date.
3. `assets/veganfarm-project-routing.js` classifies published Fund Grant appeals using `type`/assistance-type terms, rather than an authoritative stored project category. This must not be presented as verified, Admin-correctable project classification.
4. `supabase/functions/veganfarm-founder-admin/index.ts` has Founder-gated `case_review`. For rescue cases, status `completed`, `recovered`, or `closed` sets `extra.completed` and `extra.completed_at`; the action also updates `publication` through `vf_founder_case_review` and attempts to copy approved completion photography. Audit whether completion and publication changes can partially succeed.
5. `supabase/migrations/20261210135500_founder_case_review_rpc.sql` defines the privileged review RPC. The actual hosted function definition, permissions, policies and migration history are **not** verified by this repository audit.
6. Verified donations are aggregated for the public funding dashboard. Financial totals must derive from real verified donation rows, not unverified application estimates.

## Blocker: target environment is NOT connected
The connected Supabase account currently lists only `Veganfarm Health QA` and `Veganfarm Health`. Neither is the Welfare project's production Supabase instance, which is referenced in existing site source as `isijlklxfdqhrlpjxadj`. Do not call SQL, migrations, Edge Function deployment or schema modification on either Health project.

## Required safe-read preflight after Welfare access is connected
- Confirm project ID matches the Welfare site's configured endpoint and identify production versus QA.
- Read, without mutating: actual `rescue_cases` and `fund_grant_applications` column definitions; all enum/check constraints; RLS; grants; audit triggers; public read filters; `vf_founder_case_review` definition; donation linkage; and private/public Storage policies.
- Count status buckets only where authorized, with no beneficiary PII or precise coordinates exported.
- Compare deployed Edge Functions and database migration history to repository source.
- Establish an isolated Welfare QA database or disposable fixture environment before executing a migration. Never test changes in an unrelated Health project.

## Implementation acceptance conditions (not yet achieved)
1. Every newly submitted appeal has one **persisted** project category: Animal Welfare, Education or Social Welfare, with Admin-authorized correction and an audit record.
2. Pending, rejected and unverified cases cannot be exposed by public endpoints or cache; public photos are explicitly approved and private evidence remains private.
3. Only approved, active cases appear on the correct project page; an authorized transition to completed/closed removes them from all active lists and inserts them once in Impact, preserving category and verified completion date.
4. Repeated approve/close requests are idempotent; concurrent requests cannot produce duplicate publication or Impact entries.
5. Existing donation authorization, recipient details, verification, split allocations and audit history remain unchanged; amounts shown publicly can be reconciled to verified donations.
6. Browser regression including all six phone widths and admin access gates passes, along with database/RLS tests. Publish only after review and successful tests in actual Welfare QA.

## Immediate disposition
This document is a **repository audit and a safety-gated implementation plan**, not a completed backend implementation or database certification.
