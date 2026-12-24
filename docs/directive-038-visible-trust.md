# Directive 038 — Visible Trust and Founder Workspace Polish

## Objective

Continue from the accepted Directive 037 visible-impact baseline without merging, deploying, applying hosted migrations, or initiating real payments.

## Branch isolation

- New branch: `welfare-directive-038-visible-trust`
- Starting point: `4996e1208467e6d013e4e9a55e5312507c41a93e`
- Directive 037 source branch is preserved.
- Production `main` is preserved at `77b5325f5b192d2a4a502c9d32c808dfeba3e5c1`.

## Visible implementation in this execution

Updated `scripts/preview-demo.css` to improve the offline Founder financial command-centre demonstration:

- Clearer premium forest-green, warm-ivory and champagne-gold visual hierarchy.
- More legible financial metric cards with consistent numeric treatment.
- Improved financial allocation tiles, navigation hover/focus states and quick-link interactions.
- Better mobile spacing and touch-target presentation.
- Reduced-motion handling for users who request less animation.
- No synthetic amount or status was changed; all demonstration data remains explicitly synthetic.

Updated `.github/workflows/sprint01-preview.yml` so the Directive 038 branch is included in the isolated preview workflow's push-branch filter. Existing preview scripts remain the acceptance path.

## Safety boundaries

- No production branch writes.
- No hosted Supabase reads or writes.
- No schema migration or deployment.
- No real donation, payout or payment operation.
- No credentials or secrets added.
- Offline demonstration actions remain isolated from operational records.

## Acceptance status

| Check | Status |
|---|---|
| New isolated branch created from Directive 037 | Complete |
| Founder demo visual polish committed | Complete |
| Preview workflow branch filter updated | Complete |
| New branch HEAD independently read back | Complete |
| Production main independently read back | Unchanged |
| Fresh Directive 038 browser workflow | Not yet observed |
| New ZIP and screenshot artifact | Pending workflow execution |
| Hosted schema / gateway certification | Blocked pending Welfare project access |

## Current references

- Branch: `welfare-directive-038-visible-trust`
- Latest commit at report creation: `86fc05bb4a1d7bcb73345fe30cfc97e98062e219`
- Production main: `77b5325f5b192d2a4a502c9d32c808dfeba3e5c1`

Do not treat this branch as production-ready. Do not merge it without explicit Founder authorization.
