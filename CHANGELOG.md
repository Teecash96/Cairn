# Changelog

## Unreleased

- Add Stellar wallet sign-in auth endpoints (`/api/auth/stellar/challenge` and `/api/auth/stellar/verify`) with SEP-53 signature checks, session wallet labels, and tests. Existing Nimiq sessions and challenges keep working.
- Allow Stellar addresses to own and join protected team workspaces with the same roles and permissions as Nimiq addresses; existing Nimiq teams keep working.
- Add a Freighter `signMessage` bridge and Stellar sign-in path in the session layer, so a Stellar wallet can authenticate and use team workspaces.
- Add owner-funded Stellar escrow, per-reward contract routing so existing tasks and proof receipts stay usable after a contract deploy, and a tested owner-funded testnet contract. The live Worker keeps `STELLAR_OWNER_FUNDING_READY=0` until the rollout plan is run.
- Add a public escrow status page, builder and team delivery history, and public escrow/history API routes.
- Add an embeddable verified-delivery SVG badge and Markdown snippet on builder history pages.
- Block task return and resubmit after an escrow proof is recorded on Stellar, so the receipt always matches the final work.
- Add a clear mobile fallback in the Team panel: Freighter needs a desktop browser, and Cairn's service signer handles funding, approvals, and refunds on a phone.
- Run the escrow contract tests and release WASM build in CI, publish the WASM hash, and document how to compare a deployed contract with the source.
- Set public-page titles, descriptions, canonical links, and social tags on the Worker from live delivery history, escrow entries, and released proof receipts, so link previews work without app scripts.
- Add a testnet-only Get test funds button in the Team panel that adds XLM with Friendbot and sends 10 test USDC after the wallet adds the USDC trustline, with trustline steps and copy buttons in the same card.
- Run a scheduled Worker task every 15 minutes to claim rewards after the deadline, record the release on the team and public index, and refresh open escrow task TTLs every 14 days.
- Add an AI reward planner that suggests rewards and assigned or open-bounty mode for unfunded tasks.
- Add wallet inbox escrow reminders and a one-click claim-after-deadline action.
- Add trustline setup help and pre-claim trustline warnings.
- Add a demo pack and real-wallet rehearsal checklist.
- Add an editable report workspace for progress updates, milestone reviews, validation reports, and stakeholder briefs.
- Draft reports locally from tasks, check-ins, evidence, blockers, decisions, next steps, and teammate activity.
- Keep report drafts in the local route and JSON backup until the owner copies them.

## 1.6.0 — 2026-09-18

- Reframe the product from plan generation to an idea-to-release execution loop.
- Add a three-step first-run guide and open the sample route on Today.
- Correct structured data that incorrectly advertised a 1 NIM product price.
- Replace the invalid social preview file with a reproducible 1200 × 630 brand asset.
- Remind builders with meaningful progress to save a restorable JSON backup.
- Add sampled privacy-safe service diagnostics without prompts, URLs, identifiers, wallets, bodies, or network addresses.
- Add Playwright mobile overflow, product-route, metadata, and WCAG A/AA checks to CI.
- Refresh public descriptions, examples, repository documentation, and social metadata.
- Document the competition-readiness improvements, their purpose, verification evidence, and remaining manual wallet tests.

## 1.5.0 — 2026-09-18

- Add a Today workspace with one recommended next task and live project signals.
- Add structured daily check-ins that update the next action.
- Add progress-aware AI replanning with an explicit privacy boundary.
- Add a private chronological build journal for task, check-in, experiment, and release events.
- Add validation experiments with hypotheses, smallest tests, targets, results, and decisions.
- Add release readiness and a copyable launch pack with product copy, social copy, demo outline, known issues, and metrics.
- Preserve execution history in JSON backup while excluding it from public shares and team Track snapshots.

## 1.4.0 — 2026-09-17

- Discover protected teammate work automatically from the connected Nimiq wallet.
- Assign tasks to an Editor wallet and add a personal **My tasks** filter.
- Let assignees submit completion proof for owner approval or return with feedback.
- Record authenticated team activity with wallet identity and server timestamps.
- Allow direct NIM rewards only for the approved task assignee.
- Queue overlapping team edits and show saving, saved, error, and retry states.
- Explain device-local personal plans and JSON backup in Routes.
- Prevent removal of teammates who still own open tasks.


## 1.3.0 — 2026-09-17

- Separate Routes into Personal work and Teammate work.
- Remember protected teammate routes on the device for the wallet that opened them.
- Reopen remembered team work through the existing wallet-signature gate.
- Add compact empty states, role labels, route counts, and mobile overflow protection.

## 1.2.0 — 2026-09-17

- Add an explicit Nimiq wallet connection step at the top of the landing form.
- Keep one-time signature verification separate from wallet selection.
- Let invited teammates connect, sign, and open Track without creating a plan.
- Add narrow-screen wrapping and overflow protection to the wallet identity panel.

## 1.1.1 — 2026-09-16

- Remove the Cairn donation button and optional support checkout from the app.
- Keep Nimiq wallet identity and direct teammate rewards.

## 1.1.0 — 2026-09-16

- Add direct, verified NIM rewards for teammates who complete tasks.
- Add automatic reward confirmation with receipt-safe resume behavior.
- Add revocation for public links and protected team workspaces.
- Add versioned JSON backup and restore without transferring server access.
- Add native mobile sharing and a PNG social preview.
- Expand privacy documentation and automated coverage for the new workflows.

## 1.0.0 — 2026-09-16

- Turn a rough idea into an editable PRD, visual map, user flow, build plan, and tracker.
- Add targeted AI refinements with review before apply.
- Add optional NIM support with automatic network confirmation and recovery.
- Preserve receipt replay protection and legacy credits in an atomic SQLite Durable Object.
- Add wallet-protected team Track workspaces with Viewer and Editor roles.
- Add local-first storage, public read-only sharing, Markdown export, and privacy pages.
- Add CI, production deployment automation, release checks, and contribution templates.
