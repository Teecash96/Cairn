# Competition improvements

This document records the product and engineering work completed for Cairn's
competition release. It explains what changed, why it matters, and how each
change is verified.

## Product direction

Cairn is no longer presented as only an AI plan generator. Its product route is:

**Idea → Plan → Focus → Execute → Check in → Validate → Replan → Approve → Reward → Release**

The distinction from a general AI chat is the persistent execution system after
generation: editable product structure, daily focus, evidence, wallet-native
teamwork, task approval, USDC escrow rewards for teammates, and release preparation.

## Improvements shipped

| Area | Improvement | Why it matters |
| --- | --- | --- |
| First run | The first screen names the target user, the problem with AI chats and static documents, the execution outcome, and then explains **Plan once**, **Work daily**, and **Finish together** | A new user or judge can understand who Cairn is for, why it exists, and what makes it different before connecting a wallet |
| Product proof | The sample route opens on **Today** and exposes Today, Plan, Flow, Build, and Track | Judges can inspect the execution loop without a wallet or generated plan |
| Generation recovery | A structurally incomplete AI plan is regenerated once with an explicit semantic checklist | A temporary model formatting mistake no longer forces the user to repeat wallet verification and generation manually |
| Daily execution | Today recommends one available task and shows progress, blockers, reviews, and active experiments | Cairn helps a builder act instead of stopping at a generated document |
| Wallet action inbox | Routes combines personal next moves, assigned team work, owner reviews, ready rewards, blockers, and signed activity for the verified wallet | A builder or teammate can return and know what needs attention across projects without creating an account or a new plan |
| Learning loop | Check-ins, validation experiments, the build journal, and progress-aware replanning are connected | Decisions can respond to evidence without replacing completed work |
| Reporting | Progress, milestone, validation, and stakeholder drafts are built from recorded execution data and remain fully editable | Builders can communicate what happened without reconstructing the project from memory |
| Teamwork | Nimiq wallet identity supports team discovery, roles, assignments, proof, owner review, and activity history | Named teammates can work in a protected Track workspace without creating Cairn accounts |
| Rewards | An owner funds a reward on an assigned task or as an open bounty in a Soroban escrow contract on Stellar testnet; the Worker records the proof hash and claim deadline on submission and releases the token to the teammate's Stellar address on approval or deadline claim. Owners can connect Freighter to sign approvals and refunds, choose a token per task, and share a public proof receipt | Payment is tied to verified contribution and the contract releases funds only to the recorded worker address. Legacy NIM rewards from the original build remain visible as history |
| Release | Release mode checks readiness and creates product copy, social copy, a demo outline, known issues, metrics, and release notes | The workspace continues through launch instead of ending at planning |
| Recovery | Meaningful progress triggers a JSON backup reminder | Device-local work has a clear recovery path before a browser or device change |
| Accessibility | Secondary text meets WCAG AA contrast, browser zoom remains available, and the phone layout has no horizontal overflow | The core route remains readable and usable in a portrait mobile WebView |
| Trust | Product metadata correctly describes Cairn as free; the public privacy copy explains each data boundary | Users are not shown an obsolete 1 NIM product price and can understand what leaves the device |
| Operations | Sampled logs contain only API category, method, status, and duration | Service failures can be diagnosed without recording prompts, URLs, identifiers, wallets, bodies, or network addresses |
| Usage evidence | A public dashboard counts distinct signed wallets, activation, repeat use, completed product actions, legacy NIM rewards, and Stellar escrow rewards funded, proved, released, and USDC released | Judges can inspect real use while raw wallet addresses and project content remain private |
| Presentation | The social preview is a valid 1200 × 630 PNG showing the escrow task board, and the README includes current escrow board and proof receipt screenshots | Shared links and the repository show the current Stellar product instead of an outdated planning-only description |

## Automated release evidence

Every pull request to `main` runs the same validation gate before deployment:

- strict TypeScript checks for the client and Worker
- the complete client and Worker unit test suite, including privacy-safe usage accounting
- a tracked-file and Git-history secret scan
- a production dependency audit
- a production Vite build
- seven mobile Chromium end-to-end checks covering the landing message, sample
  route, wallet action inbox, protected invites, horizontal overflow, JSON-LD
  metadata, and automated WCAG A/AA rules

The deployment job runs only after validation succeeds. It rebuilds the app and
deploys the Worker and static assets through Wrangler.

## Privacy boundaries

- Personal plans, private task metadata, check-ins, experiments, journal entries,
  and release drafts stay on the device unless the user chooses an action that
  needs server processing.
- A public share is read-only and excludes private notes, priorities, and
  dependencies.
- A protected team workspace exposes Track data only to named, signed Nimiq
  wallets. It excludes the PRD, flow, Build summary, private notes, priorities,
  and dependency details.
- Planner generation and refinements send only the data required for that
  selected action.
- Cairn has no email, password, profile, or Cairn username. The wallet address
  is the identity and permission key. Reward payouts go to the teammate's
  Stellar address.
- Aggregate product evidence uses a keyed wallet digest created inside one
  Durable Object. It does not store raw wallet addresses or project content,
  and referral cohorts smaller than three wallets remain hidden.

## Live verification and remaining manual evidence

On 17 December 2026 the deployed site ran in headless Chromium at a 390 × 844
mobile viewport with local Nimiq-compatible test signers and a
Freighter-compatible test signer backed by a real funded Stellar testnet keypair.
The run confirmed plan and team creation, Freighter-signed funding and refund,
open bounty funding and claim, proof submission, approval and release with a
trusted worker wallet, public receipt verification on-chain, usage counts, zero
horizontal overflow, and no console errors.

Automation still cannot replace a real device and wallet UI test. Before the
final competition demonstration, confirm on a physical phone in Nimiq Pay and
with the real Freighter browser extension:

1. The owner connects a Nimiq wallet and creates a protected team workspace.
2. The invited wallet opens Team work without creating a plan.
3. The owner connects Freighter and funds a small reward, then refunds it with
a Freighter signature. Confirm the task board shows **In escrow** then **Refunded**.
4. The owner funds an open bounty; an Editor claims it with a Stellar address,
submits proof, and the owner approves. The board shows **Proof submitted** with
a claim deadline, then **Released**.
5. Open the public `/proof/<teamId>/<taskId>` link and confirm **Verified on
Stellar testnet**. Check `/usage` counts the escrowed rewards.

Record this test in the demo video because it is the clearest proof that Cairn
does more than a general AI chat.
