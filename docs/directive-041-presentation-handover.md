# Directive 041 — Same-day presentation handover

## Scope
Production `main` and PR #40 are unchanged. This is a presentation-focused isolated branch.

## Visible changes
- Full-bleed, gradient-overlaid photograph on homepage, with additional dog image and verified-content-first layout.
- Three photographic project cards preserving their existing destinations.
- Photographic story feature, adoption/volunteering/grant gallery and ten quick links.
- Route-specific photographic introduction banners on About, Cases, Appeals, Animal Welfare, Education, Social Welfare, Support, Fund Grant, Adoption, Volunteer, Contact, Team and other public pages.
- Founder dashboard quick navigation to finances, donations, settlement, appeals and audit.
- Reduced-motion preferences and keyboard-visible focus treatment.

## Photography boundaries
The site uses **illustrative Unsplash stock photography**, **never documentary evidence**. Images downloaded during the CI preview are optimized to 1200–1750px wide and quality 76. Browser preview CSP disables external connections, so it serves photos locally.
Unsplash original image IDs: photo-1548199973-03cce0bbc87b, photo-1552053831-71594a27632d, photo-1500595046743-cd271d694d30, photo-1509062522246-3755977927d7, photo-1559027615-cd4628902d4a, photo-1524178232363-1fb2b075b655, photo-1543466835-00a7907e9de1, photo-1450778869180-41d0601e046e, photo-1529156069898-49953e39b3ac.
Photo license: https://unsplash.com/license
No images are represented as real case evidence.

## Functional and data safety
- Existing forms, databases, public appeals, role-based Founder/Team gates and financial RPCs are not replaced.
- Isolated preview blocks external network and payments, and uses clearly labeled synthetic Founder/Team demonstration workflows.
- Photo banners and navigation are additive, with errors and missing content handled by the original routes.
- No live hosted migration, real payment, recipient edit, main merge or PR #40 modification.
- Production readiness remains NO-GO; hosted Welfare schema and payment gateway certification still require authorized independent review.

## How to view
Download the `isolated-website-preview` artifact from the passing Directive 041 preview workflow and extract its ZIP. Try opening `index.html` directly in Chrome. If the browser blocks local file scripts, serve the extracted directory using any static-file hosting environment; never use the production GitHub Pages deployment for this preview.
