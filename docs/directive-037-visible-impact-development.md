# Directive #037 — Visible impact development and continuous backend engineering

**Status: VISIBLE IMPLEMENTATION + ISOLATED BROWSER CERTIFICATION PASSED. Production remains NO-GO.**

Date: 2026-12-24  
Repository: `veganfarmmovement/Welfare`  
Development branch: `welfare-directive-037-visible-impact`  
Base: `welfare-directive-036-integration` at `2a1311cb5cacf557b5b6e2cda50f591d924689d4`.

## Safety boundary

- Production `main` was not changed, merged or deployed.
- The backend development branch and frontend development branch remain unchanged.
- No hosted Welfare database migrations, writes, financial changes or payments were performed.
- The isolated website preview blocks outbound backend connections and payment submission.
- Synthetic donations, expenses, settlement attempts, evidence markers and appeal records exist only in browser memory in the preview.
- A synthetic evidence marker is not a bank document, uploaded file, proof of payment or real settlement.

## Branch refs

| Branch | Verified HEAD |
|---|---|
| `welfare-backend-hardening-01` | `4d50519a64af35611cb41015f19fd03652aa9b0e` |
| `welfare-development-sprint-01` | `6aabc8b4fc98a294c6072279b7d978be830358f1` |
| `welfare-directive-036-integration` | `2a1311cb5cacf557b5b6e2cda50f591d924689d4` |
| `main` | `77b5325f5b192d2a4a502c9d32c808dfeba3e5c1` |
| `welfare-directive-037-visible-impact` | implementation HEAD at time of report: `d9685c852c953c54c20817d4e4208f06c5d2b053` |

## Visible implementation

### 1. Founder Financial Command Centre

The authenticated Founder dashboard now has a dedicated **Financial command centre** navigation item and overview panel.

- Backend snapshot timestamp is displayed.
- Donations received and verified donation count are separate metrics.
- Funds allocated follow the recorded 80% project share.
- Approved expenses include approved, processing and paid obligations.
- Paid expenses remain separate from approved commitments.
- Available balance is shown from the authoritative settlement snapshot.
- Approved unpaid, processing and failed settlements are counted separately.
- Recent settlement attempts are visible.
- Unavailable backend data is labelled unavailable, not silently represented as verified zero.
- Shortcuts lead to donation review, payment settlement and audit history.

The Payment Settlement Centre continues to provide evidence upload, payout reference entry, verification, failure handling, retry and settlement history through the existing authenticated Founder API. Approval is not treated as proof of payment.

### 2. Interactive isolated demonstration

The downloadable preview now has a separate local-only synthetic workflow:

- Review and verify a synthetic donation.
- Reject a second synthetic donation.
- Review an illustrative expense.
- Start settlement processing.
- Attach a synthetic evidence marker.
- Verify a synthetic settlement and display a DEMO reference.
- Record payment failure and create a retry attempt.
- View the synthetic audit trail.
- Submit a synthetic Team appeal and approve it as Founder.
- Verify that the approved appeal appears under its selected public project.

All controls are local preview state only. No real database, backend RPC, storage bucket, session, payment provider or payment account is contacted.

### 3. Design

The Founder financial panels use the established forest-green, warm-ivory and champagne-gold palette. The layout is responsive and includes mobile and desktop evidence capture.

The public homepage and project pages retain the existing credited editorial photography and project-image presentation. No unverified impact counts or new real-world photographs were invented.

## Implementation commits

- `d9e97cbb93461d31a429597e12ff03b07d3c4bf8` — authoritative Founder financial command centre and navigation.
- `03454d18f5fa29e477ff435d78ac64128cab085b` — premium financial centre styling.
- `d86ddeae6bccf9d7a2a27ad4e3077a9c92b93705` — interactive synthetic financial and settlement demonstration.
- `db61c51169dc347afcbeeaaf38a38d684f9dc06f` — demo finance layout styling.
- `6bf6991dfdb88a1fc314c38e473dbb6864a093ba` — synthetic workflow browser acceptance test.
- `7127304394a446cbc5be275a8b6e7fe2cdd4b584` — preview README and safety explanation.
- `c2f4464a81d4fe1304bd2edf4b0bd81c3312181a` — isolated preview workflow branch and test.
- `1c87eab2519766f9fe48476326cf0fdf7e755320` — isolated PostgreSQL/Deno workflow enabled on Directive #037 branch.
- `ae53c59144e6d268b45eb8fba3037b7f655d7b6a` — all backend certification gates enabled.
- `dd21230839828b176edd41b5339b6c989c5d67b8` — clarify verified-only donation receipts.
- `dcf42bde8b85720e637ab7170c24d687f316a137` — finance command centre responsive browser assertions.
- `ada4902553a0c3fdacfbc17c30ddda239a24dd0d` — include new finance route in responsive route sweep.
- `afe968ea9d8994dd90fbaed395b7e66b0ef16471` — add a second pending synthetic donation for rejection demonstration.
- `8332107407146c934003aadb54efb8f7412fc916` — verify and reject synthetic donation browser assertions.
- `d9685c852c953c54c20817d4e4208f06c5d2b053` — stabilize browser navigation between Founder financial routes.
- `5ffb7135553deb747df5bbbc8fe75d5e37e0834d` — correct synthetic donation test targeting when two pending examples are present.
- `80c886776094d61dc0c3279e9de65bf7111f4049` — capture before-and-after Founder dashboard screenshots.
- `3fd011334480be48725382957ba5c300bd911923` — add baseline checkout and before/after screenshot certification to preview workflow.

## Certification evidence

### Backend and database

- [Workflow #51615751763 — PostgreSQL 16, financial concurrency, settlement migration/lifecycle tests, actual Deno HTTP handler and PostgreSQL-backed RPC integration](https://github.com/veganfarmmovement/Welfare/actions/runs/51615751763) — **Passed**.
- [Workflow #51615593280 — PostgreSQL 16 and Deno isolated gates](https://github.com/veganfarmmovement/Welfare/actions/runs/51615593280) — **Passed**.
- [Workflow #51614941863 — Directive #036 settlement integrity hardening and lifecycle assertions](https://github.com/veganfarmmovement/Welfare/actions/runs/51614941863) — **Passed**.

These are local disposable PostgreSQL and Deno runtime certifications, not hosted Supabase gateway certification.

### Browser and preview

- [Workflow #51615534047 — isolated website preview, settlement dashboard browser tests, synthetic demo tests, responsive route sweep and ZIP/evidence artifacts](https://github.com/veganfarmmovement/Welfare/actions/runs/51615534047) — **Passed**.
- [Workflow #51616444227 — Founder finance responsive tests, synthetic donation approve/reject, settlement simulation, audit history, Team appeal publication and responsive route sweep](https://github.com/veganfarmmovement/Welfare/actions/runs/51616444227) — **Passed**. Artifacts: `isolated-website-preview` (ID `17781081862`) and `isolated-preview-evidence` (ID `17779689478`).
- [Workflow #51616763341 — before/after Founder dashboard screenshots against the Directive #036 baseline, mobile/desktop comparison, settlement tests, synthetic workflow tests and full responsive route sweep](https://github.com/veganfarmmovement/Welfare/actions/runs/51616763341) — **Passed**. Download artifacts: `isolated-website-preview` (ID `17780641650`) and `isolated-preview-evidence` (ID `17779968055`). The evidence ZIP contains before/after desktop and mobile screenshots plus route, safety and workflow reports.
- [Workflow #51615800817 — intermediate responsive dashboard run](https://github.com/veganfarmmovement/Welfare/actions/runs/51615800817) — failed because the test tried to click a hidden navigation element; test navigation was corrected to use the route directly.
- [Workflow #51616097063 — intermediate synthetic demo run](https://github.com/veganfarmmovement/Welfare/actions/runs/51616097063) — failed because two pending synthetic donations made the verify locator ambiguous; the browser test was corrected to select the first pending row in commit `5ffb7135553deb747df5bbbc8fe75d5e37e0834d`. The corrected complete preview run #51616763341 passed.
- Newer responsive dashboard and full preview runs are being executed after that correction. Do not treat them as passed until their final GitHub conclusions are available.

## Hosted schema compatibility

A read-only project metadata request for Welfare project `isijlklxfdqhrlpjxadj` returned:

`MCP error -32600: You do not have permission to perform this action`

No hosted table, migration, constraint, function, trigger, grant or RLS comparison could be made. No alternate project was substituted.

Administrator action required: grant the connected read-only Supabase integration permission to inspect the Welfare project, then repeat metadata, table/column, migration history, function, trigger, grant and RLS comparisons. Do not grant write access for this review.

## What the Founder can open and test

On the isolated preview only:

1. `#admin` — Founder demonstration overview.
2. `#admin-finance` — financial command centre.
3. `#admin-donations` — synthetic donation verification and rejection.
4. `#admin-expenses` — synthetic payment settlement lifecycle.
5. `#admin-audit` — synthetic audit history.
6. `#team` — submit a synthetic appeal.
7. `#admin-cases` — Founder approval of that synthetic appeal.
8. `#aashram-education-appeals` — see the approved synthetic appeal in its correct public project.

The preview is offline and has no connection to production. Do not enter real credentials or personal information. The screenshot artifacts include `before-founder-dashboard-desktop.png`, `before-founder-dashboard-mobile.png`, `after-founder-dashboard-desktop.png`, and `after-founder-dashboard-mobile.png`, alongside the real Founder financial dashboard screenshots and synthetic appeal publication screenshots.

## Remaining acceptance work

- Obtain final green results for the newest responsive Founder finance and synthetic browser workflow run.
- Download and inspect the newest ZIP and screenshot artifact set.
- Repeat the hosted schema compatibility comparison after read-only project access is restored.
- Continue expanding public project pages, About, volunteer, adoption and grant interfaces in subsequent visible sprints.
- Continue actual storage-object byte integrity, session revocation, evidence ownership and retry/concurrency checks before production certification.
- No production merge, deployment, hosted migration or payment is authorized.

**Decision: Directive #037 visible-sprint acceptance is PASSED on the isolated development branch: the Founder financial command centre, payment settlement interface, interactive synthetic demo, Team-to-Founder-to-public-project journey, PostgreSQL/Deno certification, responsive browser certification, before/after screenshots and downloadable preview artifacts are available. Hosted Welfare schema compatibility remains unverified because read-only project access is denied; hosted gateway certification is also outstanding. Production remains NO-GO.**
