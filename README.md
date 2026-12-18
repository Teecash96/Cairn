# Cairn

**Turn your app idea into work your team can finish.**

> **Stellar Hacks: Full Orbit entry (December 2026).** Cairn started as a Nimiq
> Pay mini app. For this hackathon we added Stellar USDC task rewards: a Soroban
> escrow contract that holds a teammate's reward and releases it only after the
> owner approves the proof. Owners can also fund open bounties, sign approvals
> and refunds with Freighter, set a claim deadline, and pay a different Stellar
> asset per task. Each released reward has a public proof receipt page. The old
> direct NIM rewards are legacy and are marked below. The contract is **live on
> Stellar testnet**, the Worker is deployed with it, and full reward, refund,
> bounty, release, and receipt flows ran through the deployed site — see
> [Contract ID and transactions](#contract-id-and-transactions).

[![CI](https://github.com/Teecash96/cairn/actions/workflows/ci.yml/badge.svg)](https://github.com/Teecash96/cairn/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-2455d6.svg)](LICENSE)

[Open Cairn](https://cairn.cairn-planner.workers.dev/) ·
[Live usage evidence](https://cairn.cairn-planner.workers.dev/usage) ·
[Contract ID and transactions](#contract-id-and-transactions) ·
[How to run](#how-to-run) ·
[Escrow contract](contracts/task-escrow/README.md) ·
[Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail) ·
[Original competition](https://miniappscompetition.com/submissions/cycle2) ·
[Architecture](docs/architecture.md) ·
[Daily execution](docs/product/daily-execution-loop.md) ·
[Usage method](docs/product/usage-evidence.md) ·
[Competition improvements](docs/product/competition-improvements.md) ·
[Release checklist](docs/release-checklist.md) ·
[Demo pack and real-wallet rehearsal](docs/demo-script.md)

![Cairn turns a rough idea into work that ships through planning, focus, validation, collaboration, rewards, and release.](docs/screenshots/cairn-01-social-preview.png)

*The social preview, Stellar escrow board, and proof receipt are from the
current Stellar testnet build. The Plan, Flow, Build, and Track tour images
below are from the original Nimiq build.*

Cairn is a wallet-native execution workspace for indie builders and small
product teams who lose good ideas inside AI chats and static planning documents.
It turns an app idea into an editable execution plan, daily priorities, and a
shared task board where wallet teammates can submit proof, receive approval,
earn rewards, and move the product to release.

Cairn started as a Nimiq Pay mini app. For **Stellar Hacks: Full Orbit**, we
added a Soroban escrow contract for task rewards in testnet USDC. The old
Nimiq/NIM parts are still in the app and are marked **Legacy** in this README.

## What Cairn does now

Cairn is not only a plan generator. It keeps the plan connected to the work,
evidence, team accountability, rewards, and release:

**Idea → Plan → Focus → Execute → Check in → Validate → Report → Replan → Approve → Reward → Release**

| Stage | What Cairn provides |
| --- | --- |
| **Plan** | An editable PRD, Visual PRD, user flow, MVP, milestones, risks, acceptance tests, and initial tasks |
| **Focus** | A Today workspace with progress signals, active blockers, reviews, experiments, and one recommended next task |
| **Inbox** | One wallet view for personal next moves, assigned team tasks, owner reviews, rewards, blockers, and signed activity across every route |
| **Execute** | A board and timeline with task status, dates, labels, dependencies, priorities, and private notes |
| **Learn** | Daily check-ins, a chronological build journal, and validation experiments that connect hypotheses to evidence and decisions |
| **Report** | Editable progress, milestone, validation, and stakeholder reports drafted from the route's real execution data |
| **Adapt** | Progress-aware AI replanning that proposes the smallest useful change without replacing completed work |
| **Collaborate** | Wallet-native team discovery, Viewer and Editor roles, assignments, My Tasks, completion proof, owner review, and a signed activity trail |
| **Reward** | **Stellar (hackathon):** the owner funds a USDC reward into a Soroban escrow contract for an assigned task or an open bounty; the contract releases it to the teammate's Stellar address on approval or after the claim deadline. Owners can connect Freighter to sign approvals and refunds, choose a token per task, and share a public proof receipt. **Legacy (original build):** direct NIM rewards for approved work |
| **Release** | A readiness check and launch pack with product copy, social copy, demo outline, known issues, metrics, and release notes |
| **Recover and share** | JSON backup and restore, revocable read-only links, and protected Track-only team workspaces |

There are no Cairn accounts. A Nimiq wallet is still the user's sign-in identity
and team key (from the original build). The private plan stays on the device by
default; Cairn sends only the data required for an action the user chooses.

For rewards, Cairn stores a separate Stellar address for each teammate. The
reward moves in testnet USDC through the escrow contract.

The landing screen explains this loop in three steps before asking for any data:
**Plan once**, **Work daily**, and **Finish together**. A sample route opens on
Today without a wallet so the complete workflow is visible before signup or
generation.

## Generated builder pack

The first generation creates:

- a **product requirements document** — summary, problem, target user, core
  features, user stories, success criteria, and an explicit list of what it
  assumed and what it left out
- a **Visual PRD** — a one page canvas that shows the problem, user, promise,
  first release, proof, and guardrails in one scan
- a **user-flow diagram** — five to eight connected steps from first open to
  finished task, including one real decision point with both outcomes
- a **Build plan** — a small MVP scope, three milestones, risks, acceptance
  tests, and the next action
- a **Today workspace** — one recommended task, progress signals, daily
  check-ins, validation experiments, editable reports, a private build journal,
  and release mode
- a **Track workspace** — a local project board and timeline for milestones,
  task status, due dates, labels, priorities, notes, and simple blockers
- a **Reality check** — three prioritized concerns with the smallest test or fix

Every field is editable. Your plan is local by default. Cairn uses practical MVP
planning rather than Scrum process. Plans and planner refinements are free. An
optional protected team workspace lets the owner share only Track with named
Nimiq wallets.

A cairn is a stack of stones left to mark the route for whoever comes next. That
is what a PRD is for.

## Why Cairn instead of a general AI chat?

| General AI chat | Cairn |
| --- | --- |
| Produces a useful answer that becomes another document to manage | Produces one connected, editable product workspace |
| Requires the builder to invent the planning structure and prompts | Creates the PRD, visual map, user flow, MVP, milestones, risks, and tasks together |
| Ends when the response is complete | Continues into a daily execution loop, evidence, release preparation, and targeted replanning |
| Shares a conversation or copied text | Shares a read-only plan or wallet-protected Track workspace with Viewer and Editor roles |
| Depends on an account and cloud history | Keeps the private plan local by default, uses a Nimiq wallet for identity and teams (original build), and a Stellar escrow contract for USDC rewards |

The difference is not only generation. Cairn turns a response into a product
system a builder and a named teammate can use after the prompt is over.

## Product tour

### Stellar escrow board and public proof receipt (current build)

| Escrow rewards on the task board | Public proof receipt |
| --- | --- |
| ![Task board showing refunded, proof submitted, released, and in escrow rewards.](docs/screenshots/cairn-06-escrow-track.png) | ![Public proof receipt verified on Stellar testnet.](docs/screenshots/cairn-07-proof-receipt.png) |

### Original planner views (original Nimiq build)

| Plan | Flow |
| --- | --- |
| ![Editable Cairn product plan on a phone.](docs/screenshots/cairn-02-plan.jpg) | ![Connected Cairn user flow on a phone.](docs/screenshots/cairn-03-flow.jpg) |
| **Build** | **Track** |
| ![Cairn MVP and milestone builder pack on a phone.](docs/screenshots/cairn-04-build.jpg) | ![Cairn task board and next action on a phone.](docs/screenshots/cairn-05-track.jpg) |

---

## Why it exists

The gap between "I have an idea" and "I can start building" is a blank page.
Filling it properly takes a product manager twenty minutes of structured
thinking, and most ideas never get those twenty minutes — so they either die or
get built without a plan.

Cairn brings that structured thinking to a phone with a signed Nimiq wallet
session (original build) and no payment wall.

## How it works

Sign-in is still the original Nimiq wallet flow. The new Stellar reward flow is
described in [Stellar USDC task reward escrow](#stellar-usdc-task-reward-escrow).
Freighter, the desktop browser extension for Stellar owner wallets, needs a
desktop browser. On phones, the Team panel explains that Cairn's service signer
handles funding, approvals, and refunds.

1. Describe the idea in your own words. One field is required.
2. Tap **Generate plan**. In Nimiq Pay, Cairn asks the injected wallet to connect
   and sign a short login challenge. In Chrome, Nimiq Hub opens the wallet for the
   same signature flow. This creates a short lived server session. The prompt
   happens on the action you already chose to take.
3. Gemini writes the full builder pack. It takes about twenty seconds.
   If the first response is valid JSON but misses a required planning section,
   Cairn automatically regenerates it once with an explicit completion checklist.
4. Open **Today** for the next useful task, progress, blockers, approvals, and
   active validation tests. Add a short check-in when reality changes.
5. Open **Routes** and verify the connected wallet to load one cross-project
   action inbox. It shows personal next moves, assigned work, reviews, rewards,
   blockers, and recent signed team activity without creating a Cairn account.
6. Edit anything. It autosaves to your device.
7. Open **Plan** and choose **Map** for a one page view of the problem, user,
   promise, first release, proof, and guardrails.
8. Open **Track** to update task status, dates, labels, blockers, and private
   notes. Changes save on this device.
9. Choose **Replan from progress** after a check-in. Cairn uses the task state,
   blocker, and validation evidence to propose the smallest useful adjustment.
10. Open **Reports** in Today to draft an editable progress update, milestone
   review, validation report, or stakeholder brief from the work already recorded.
11. Use **Release mode** to check readiness and copy a launch pack with release
   notes, product copy, social copy, a demo outline, known issues, and metrics.
12. Copy the plan as Markdown, share a public read only link, or create a protected
   team workspace for Track.

### Daily execution

The **Today** tab is Cairn's return loop. It recommends one available task,
summarizes progress and blockers, and stores short check-ins. Task transitions,
check-ins, experiments, decisions, and releases form a chronological build
journal. Validation experiments connect a hypothesis to a smallest test, a
success target, evidence, and a continue/change/stop decision.

These records remain in the private local plan and its JSON backup. They are
not added to public shares or protected team Track snapshots. Choosing
**Replan from progress** sends a compact check-in summary plus task status,
task due dates, and milestone blocker state to Gemini. It never sends private
notes, priorities, dependencies, wallet assignments, or reward data.

### Project reports

The **Reports** section in Today turns the current route into a report without
making the owner reconstruct the project from memory. Choose one of four formats:

| Report | Best used for |
| --- | --- |
| **Progress update** | A regular summary of completed work, evidence, blockers, changes, team activity, and next steps |
| **Milestone review** | Status and outcomes across the plan's milestones, including incomplete or blocked work |
| **Validation report** | Hypotheses, tests, observed evidence, decisions, and the next experiment |
| **Stakeholder brief** | A concise update for a client, sponsor, judge, or community |

**Draft from progress** uses only information already recorded in Cairn: task
status, check-ins, validation results, blockers, decisions, next steps,
assignments, approvals, and rewards. Private task notes are never inserted into
the generated report.

The owner can edit the report type, title, audience, reporting period, and every
word of the body. **Copy report** produces Markdown for an email, document,
issue, or public update. Cairn does not publish or send it automatically.

The current draft remains in the private local route and is included in a JSON
backup. It is excluded from public plan shares and protected Track-only team
workspaces. It leaves the device only when the owner copies it.

### Planner follow ups

The Build tab has four quick actions: cut MVP scope, break work into smaller
tasks, find missing risks, and improve acceptance tests. You can also ask a
custom question. Cairn shows targeted changes in a preview before applying them.
Planner actions are free. Fair use rate limits and a daily service limit prevent
unbounded AI cost. Task status, dates, labels, notes, and blockers stay on your
device when a refinement keeps that task. Cairn sends only task text to Gemini.

### Track the work

The **Track** tab is a local owner workspace. Board view groups work into vertical
milestone lanes. Timeline view shows milestone ranges and task due dates. Use the
filters to see all, to do, in progress, done, or blocked work. A task becomes
blocked when one of its selected dependencies is not done. A milestone is blocked
only when you mark it blocked.

The first click on a task opens its editor. Status can also change directly from
the lane. Dates are never invented by AI. Notes, priorities, and dependency
details remain private to this device.

### Team workspaces

The owner can create one protected team workspace for a plan. The owner adds
Nimiq wallet addresses and chooses a **Viewer** or **Editor** role for each one.
Members must open the protected link with the wallet that was added. The link is
only a locator. The Worker checks the signed wallet session on every request.
There is no signup: no email, username, password, or profile is required. The
Nimiq wallet address is the teammate's identity and permission key.

The landing screen separates wallet selection from authorization. **Connect
Nimiq wallet** selects the address. Generating a plan—or opening a protected
team invite—then asks that wallet to sign a one-time Cairn verification message.
An invited teammate can therefore open Track directly without creating a plan.

Routes separates **Personal work** from **Teammate work**. After wallet
verification, Cairn discovers that wallet's protected teams from the server on
any device. Cairn also remembers recently opened locators on the current device.
A route row never grants access: opening it requires the matching wallet
signature. Owner-created plans remain in Personal work and can be exported as a
JSON backup.

At the top of Routes, the **Wallet action inbox** combines the current device's
personal next moves with every protected team available to the verified wallet.
Editors see assigned work and requested changes. Owners see completion proof,
approved tasks ready for a reward, and blocked milestones. Reward history and
signed team activity stay visible as proof. Existing NIM reward records still
show as legacy. Selecting an inbox item
opens the correct personal route or protected Track workspace directly.

Team members see and, when allowed, edit Track only. The shared snapshot contains
milestones, task text, status, labels, dates, and the owner's milestone blocker
flag. It does not contain the PRD, user flow, Build summary, private notes,
priorities, or dependency details. Owner changes to the team board sync through a
revision check, so a stale editor cannot overwrite a newer update. Public Share
links remain separate and read only.

The owner assigns each task to an Editor wallet. Teammates can filter **My
tasks**, submit completion proof, and wait for owner review. The owner approves
the work or returns it with a short reason. Cairn records each protected action
with the authenticated wallet and server time.

**Legacy (NIM):** in the original build, only approved work could receive a
direct NIM reward locked to the task's assigned wallet. Cairn checked the public
transaction and never held the funds. Existing NIM reward records still display
on the task board. New rewards use the Stellar USDC escrow instead.

**Stellar (USDC escrow):** the owner funds a reward on an assigned open task
or as an open bounty. The Worker locks the reward in the escrow contract and
records the contract task ID and transaction hash on the task. The task cannot
be approved while the reward is still just funded. The worker submits completion
proof; the Worker records the SHA-256 hash of the trimmed note and a claim
deadline on-chain. When the owner approves, the contract pays the teammate's
Stellar address. If the owner does not approve before the deadline, the recorded
worker can trigger a claim and the contract pays that worker. Before proof, the
owner can refund the reward. When Freighter is connected, the owner signs
approve and refund transactions; otherwise the Cairn operator signs as fallback.
The task board shows **In escrow**, **Proof submitted**, **Released**, or
**Refunded**, with a link to stellar.expert testnet. Released rewards have a
public receipt at `/proof/<teamId>/<taskId>`.

Owners can delete a workspace, revoke its link, and must reassign a teammate's
open tasks before removing that wallet. See
[wallet-native teammate accountability](docs/product/wallet-native-accountability.md)
for the original product contract and acceptance criteria.

## Public pages

The deployed Worker serves a small information layer beside the mini app:

1. `/case-studies` contains illustrative examples. They are not customer
   claims.
2. `/faq` answers product, timing, free access, sharing, and privacy questions.
3. `/privacy` explains data handling in plain language.
4. `/escrow` lists every indexed escrow task with its status, funding or release transaction, and proof receipt links.
5. `/builder/<stellarAddress>` and `/team-history/<teamId>` show public delivery history built from released proof receipts. A builder page also offers an SVG badge at `/badge/builder/<stellarAddress>.svg` and a ready Markdown snippet to embed it.
6. `/thank-you` is a simple completion page for links and demos.
7. Unknown routes show a branded 404 page.

The app has a clear response promise: most plans are ready in under 30 seconds.
The public pages use canonical URLs, Open Graph metadata, a social card,
`robots.txt`, `sitemap.xml`, and `llms.txt`.

## Nimiq identity (from the original build)

Cairn does not charge for plans or planner refinements. A signed Nimiq wallet
session proves identity for AI requests and protected teams. This is unchanged
in the hackathon build.

**Legacy:** direct NIM rewards are from the original build. Cairn does not
create new NIM rewards; new rewards use the Stellar USDC escrow. The Worker
still keeps the old Nimiq RPC lookup and the legacy SQLite-backed credit ledger
for compatibility with existing records. See
[credit ledger cutover](docs/credit-ledger-cutover.md)
before changing bindings or migrations. The checked-in production configuration
has the reconciled ledger enabled; do not change its binding, class, or object
name after it has accepted production writes.

## Public usage evidence

Cairn publishes a read-only [usage dashboard](https://cairn.cairn-planner.workers.dev/usage)
for judges and the community. It counts distinct signed wallets, activation,
repeat use, successful planning actions, team work, legacy NIM rewards, and
Stellar escrow rewards. The Stellar section counts escrow rewards funded,
proofs submitted, rewards released, and USDC released (with a proof rate).
Failed or rejected actions do not increase the product counts.

The usage ledger creates a private HMAC key inside its own Durable Object and
stores only keyed wallet digests. Raw wallet addresses, plan text, task content,
IP history, balances, and transaction details are never exposed in the report.
Referral labels are first-party, tab-scoped values such as `?ref=x-launch`, and
the dashboard hides any source represented by fewer than three wallets. The
complete metric contract is in [usage evidence](docs/product/usage-evidence.md).

## What leaves your phone

Stated plainly, because it matters:

| Data | Where it goes |
| --- | --- |
| The idea you type | Google's Gemini API, via Cairn's server, to write the plan |
| The finished plan and private Track data | Your device's local storage. **Nothing else**, unless you use a planner follow up, public Share, or a protected team workspace |
| An editable project report | Your device's local storage and JSON backup. It leaves the device only when you copy it |
| A normal plan refinement | Cairn's server and Google's Gemini API for that one follow up. The PRD, flow, and text-only builder pack are sent so the change can be targeted. Private tracker metadata is not sent |
| **Replan from progress** | Cairn's server and Gemini receive a compact check-in summary, task status and due dates, and milestone blocker state. Private notes, priorities, dependencies, wallet assignments, rewards, the full journal, and release drafts stay on the device |
| A plan you tap **Share** on | Cairn's server, so the link can be opened until you revoke it. Progress, milestone dates, task due dates, labels, and recorded reward proofs are shared. Notes, priorities, and dependencies are not shared |
| A protected team workspace | Cairn's server, so named wallet members can use Track until the owner deletes it. Milestones, task text, status, labels, dates, milestone blocker flags, and recorded reward proofs are shared. The PRD, flow, Build summary, notes, priorities, and dependencies are not shared |
| Your wallet address | Cairn's server, as the identity bound to your short lived wallet session and protected team access. The aggregate usage ledger receives it internally, converts it to a keyed digest, and never stores the raw address |
| A Stellar reward address, optional token contract, and reward amount | Cairn's server, which calls the Stellar testnet RPC to create and settle the escrow task |
| Your connected Stellar wallet address (Freighter) | Cairn's server, to prepare approve and refund transactions for your signature and to record you as task owner. Freighter signs in your browser; Cairn never sees your Stellar secret key |
| A public proof receipt link (`/proof/...`) | Publicly readable without a wallet. It shows the team name, milestone and task text, reward amount, worker Stellar address, proof hash, escrow task ID, and transaction hashes. The completion note stays private in the team workspace |
| A completion note on a task with a funded reward | Cairn's server. The Worker hashes the trimmed note with SHA-256 and records only the hash on-chain |
| A legacy NIM reward transaction hash | Cairn's server and the configured Nimiq RPC service, to verify the old reward transaction |
| A request network address | A short lived abuse counter in Cairn's server. It is not used for analytics or operational logs |

There are no analytics cookies, advertising trackers, device fingerprints, or
third-party analytics scripts. Cairn keeps first-party aggregate usage evidence
from successful, wallet-authenticated actions. The public report contains counts
only. The app loads no external fonts. Cairn's Worker sends generation requests
to Gemini, escrow calls to the Stellar testnet RPC, and legacy payment lookups
to the configured Nimiq RPC service on the server side. A ten-percent operational sample contains only API category,
method, status, and duration; it excludes prompts, URLs, identifiers, wallets,
bodies, and network addresses.

Plans are stored per device by design. Clearing the app's storage deletes them,
and there is no private copy on a server to restore from. Use **Save JSON backup**
and **Restore JSON backup** to move or recover a route. A restored file becomes
a new local route and never inherits control of old share or team links.

## Running it locally

```bash
npm install
npm run dev          # http://localhost:5173
```

To run the full local Worker, copy `.dev.vars.example` to `.dev.vars` and add a local Gemini
key. Then run `npm run build` and `npm run worker:dev`. The Worker uses its local KV store.
Never commit `.dev.vars`.

To try USDC rewards locally, also set `STELLAR_ESCROW_CONTRACT` (the deployed
contract ID) and `STELLAR_ESCROW_SECRET` (the testnet operator secret key) in
`.dev.vars`. Without them, funding a reward fails with `escrow_failed` (HTTP
503). The rest of the app still works.

Mobile browsers without Freighter can use WalletConnect when `VITE_WALLETCONNECT_PROJECT_ID` is set. Without it, Cairn keeps the Nimiq fallback. See `.env.example`.

In a production build, Chrome uses Nimiq Hub for real wallet authentication.
Only a local Vite preview with no `VITE_API_BASE` uses a synthetic wallet
and an obviously-labelled placeholder plan. This keeps local UI work walkable
without weakening the production wallet path.

When you open the deployed app in Chrome, tap **Generate plan** and complete the
Nimiq Hub popup. Allow popups for the Cairn site. Hub returns the selected wallet
address and signature to Cairn, which the Worker verifies before the free AI
action. Teammate reward payments appear only inside an owner-managed team workspace.

### On a real device

The only form factor that matters is a portrait phone inside the Nimiq Pay
WebView.

```bash
npm run dev -- --host
```

Then in Nimiq Pay: **Mini Apps → open URL → `http://<your-lan-ip>:5173`**.

Note that LAN HTTP is not a secure context, so `navigator.clipboard` and
`crypto.randomUUID` are absent there. Both have fallbacks
(`src/lib/clipboard.ts`, `src/lib/plan.ts`) — which is the whole reason to test
this way rather than only on `localhost`.

### Build

```bash
npm run check        # types, tests, secret scan, dependency audit, production build
npm run build        # vue-tsc -b && vite build
npm test             # Node's built-in test runner
npm run test:e2e     # Playwright mobile layout, product route, metadata, and WCAG checks
```

## Layout

```
src/
  lib/
    nimiq.ts       Nimiq Pay SDK wrapper. Provider methods RESOLVE with
                   `T | ErrorResponse` rather than throwing, so every call goes
                   through unwrap().
    session.ts     Which mode are we in, and whose wallet is this
    plan.ts        The data model, migration, and on-device library
    tracker.ts     Progress, dates, blocker, and dependency calculations
    api.ts         Typed client for the server
    markdown.ts    Plan → Markdown / plain text
    clipboard.ts   Copy, with a non-secure-context fallback
    stub.ts        Offline placeholder generator, dev only
  components/
    NewPlan.vue      Screen one: the description
    Workspace.vue    One route: Today, Plan, Flow, Build, Track, and Team
    ExecuteView.vue  Daily focus, check-ins, experiments, journal, and release mode
    PrdView.vue      The PRD, readable and editable
    VisualPrd.vue    A visual, editable PRD canvas
    FlowDiagram.vue  The flow diagram
    BuildView.vue    Read only builder pack summary
    MilestoneTracker.vue  Owner board and timeline tracker
    TrackerEditorSheet.vue  Task and milestone editor
    TeamPanel.vue    Owner member and permission controls
    RefineSheet.vue  Preview and apply targeted planner follow ups
    Library.vue      Everything you have made
  tests/
    client/          Migration, tracker calculations, and targeted merge tests
    e2e/             Mobile Chromium layout, accessibility, route, and metadata checks
    worker/          Auth, budget, shape, share, and team permission tests
```

## Stack

Vue 3 + TypeScript + Vite on the front, with one Cloudflare Worker serving the
app and API. KV stores sessions, explicit shares, team workspaces, rate limits,
and budget counters. A SQLite-backed Durable Object owns atomic credits and
payment receipt redemption. The escrow contract is Rust + Soroban SDK, built to
WASM in `contracts/task-escrow`. The Worker calls testnet through
`@stellar/stellar-sdk` and needs the `nodejs_compat` flag. No component library,
CSS framework, webfont, or third-party analytics is used. Type checking is
strict, including `erasableSyntaxOnly` and `verbatimModuleSyntax`.

Google Analytics is intentionally not included. Cairn is a privacy first mini
app, and adding third party tracking would contradict the disclosure shown
before generation. Local business schema, maps, and directions are also not
included because Cairn has no physical business location.

No API key, secret, or credential is committed to this repository. The Gemini
key lives only in an encrypted Cloudflare secret binding.

## Stellar USDC task reward escrow

Team owners can fund a reward for an assigned task before approval, or as an open bounty on an unassigned task. The Cairn Worker holds the reward in a Soroban escrow contract on Stellar testnet (`contracts/task-escrow`). When the editor submits proof, the Worker records the proof hash and a 14-day claim deadline on-chain. When the owner approves, the contract releases the token to the teammate's Stellar address. The task board shows **In escrow**, **Proof submitted**, **Released**, and **Refunded**.

The flow:

- **Assigned reward:** `create_task`, `create_task_for`, or `create_task_for_owner` moves the reward from the operator into the contract for a worker address. If Freighter is connected when funding and the Worker has `STELLAR_OWNER_FUNDING_READY=1`, the owner signs `create_task_from_owner` in Freighter so the reward moves directly from the owner wallet. Otherwise the operator funds it, and the on-chain task owner is the owner's Stellar wallet while refunds return to the operator.
- **Open bounty:** `create_bounty` (or `create_bounty_from_owner` for owner-funded escrow) funds a task with no worker. Any team Editor can claim it and add their Stellar address; the Worker calls `set_worker`, then assigns the task to that Editor. Open bounties live inside one team workspace, not a public marketplace.
- **Proof and deadline:** `submit_proof(task_id, proof_hash, claim_deadline)` stores the 32-byte SHA-256 hash of the trimmed completion note and the deadline. After the deadline, anyone can call `claim(task_id)` and the contract pays the recorded worker. Once a proof is recorded on Stellar, the owner cannot return the task and the editor cannot submit it again, so the proof hash always matches the final work. The owner approves, or the deadline claim applies.
- **Approve or refund:** `approve(task_id)` pays the recorded worker. `cancel(task_id)` refunds the funder, but only before a proof is recorded. Both require the task owner's signature. For user-owned rewards, the Worker prepares an unsigned transaction, Freighter signs it, and the Worker verifies and submits the signed XDR. Tasks without a user owner use the operator fallback signer. Owner-funded tasks use the owner's Stellar wallet as both owner and funder, so refunds return to the owner.
- **Per-task token:** each task stores its own token contract. The reward sheet accepts an optional Stellar asset contract (`C…`); blank uses the contract default test USDC. The worker Stellar wallet must hold a trustline for a classic asset such as test USDC before it can receive it.
- **Balance and trustline warnings:** `/api/escrow/status` checks the operator balance and whether owner-funded escrow is enabled. The Team panel and reward sheet warn below 10 USDC, and funding stops with a clear error when the balance is less than the reward. `/api/escrow/trustline` checks the wallet with a simulated token transfer. The reward sheet warns and disables funding when the worker has no trustline. The claim-bounty sheet checks the editor's wallet before any claim request; the warning stays visible, the button is disabled, and no request is sent. Both sheets show step-by-step trustline help with copy buttons for the test USDC issuer and token contract. The Worker checks the trustline again before any escrow transaction or bounty claim.
- **Testnet funds helper:** when a team owner connects Freighter, the Team panel shows trustline steps and a **Get test funds** button. The testnet-only `POST /api/escrow/test-funds` route requires a signed-in wallet, adds free XLM with Friendbot when the Stellar account is missing, and sends 10 test USDC from the operator when the USDC trustline exists. It returns a clear message when the trustline is still missing. Each wallet can get test USDC once every 24 hours, and non-testnet networks are refused.
- **AI reward planner:** owners can ask the AI to suggest a USDC amount and assigned or open-bounty mode for every unfunded task. The owner reviews and edits each suggestion before funding.
- **Wallet inbox reminders:** the wallet inbox shows review reminders before an escrow claim deadline, a due-soon reminder for workers, and a one-click **Claim after deadline** action when the deadline has passed.
- **Scheduled escrow maintenance:** a Worker cron trigger (`*/15 * * * *`) runs `runEscrowMaintenance` every 15 minutes. It claims rewards whose claim deadline passed for the recorded worker, records the release on the team and public receipt index, and calls `get_task` to extend the TTL of open tasks once every 14 days. It does nothing when no entry is due or needs a refresh.
- **Public proof receipt and history:** `/proof/<teamId>/<taskId>` shows the released reward and checks the task on Stellar testnet. When the on-chain status and worker match, it shows **Verified on Stellar testnet**. `/builder/<stellarAddress>` and `/team-history/<teamId>` list released deliveries and totals. `/escrow` lists every tracked escrow task with its status and transaction links. The Worker fills each public page's title, description, canonical link, and social tags from live public data, so crawlers and link previews work without running the app script.

**Trust model:** the Worker runs one Stellar service account, the **operator**, for creating tasks, assigning bounty workers, recording proofs, deadline claims, and fallback funding/approvals/refunds. Cairn users sign in with Nimiq wallets and can connect Freighter for Stellar ownership and owner-funded escrow. The Worker checks the Nimiq wallet session and team role before every action. For user-owned rewards, the contract checks the user's Stellar signature for approve and cancel; for owner-funded tasks it also checks the owner's signature to move the reward from the owner wallet. The operator cannot send escrow funds to any address except the recorded worker (on approve or claim) or the funder (on cancel). See [trust model](contracts/task-escrow/README.md#trust-model).

### Contract ID and transactions

Deployed on Stellar testnet on 17 December 2026. Explorer links:
[escrow contract](https://stellar.expert/explorer/testnet/contract/CBN3M5LL3KOMMT7KQQW5MYJYET5YIKPAFSUV5KEVKEQJ2GX3FLW3YG6X) ·
[deploy tx](https://stellar.expert/explorer/testnet/tx/3d8b79c8195ec983556ef344c3f2a7fb3804528cf1e8dd4d7ff7ad0e9f76b35d) ·
[WASM upload tx](https://stellar.expert/explorer/testnet/tx/28270daeb9158b9369e7a119b5aaa6c9881e602b32ad461a5105c67d372af735).

| Item | Value |
| --- | --- |
| Escrow contract (Stellar testnet) | `CBN3M5LL3KOMMT7KQQW5MYJYET5YIKPAFSUV5KEVKEQJ2GX3FLW3YG6X` |
| Operator address | `GDHFWUPWACXCOCVF4JKCEUKKWDSWRLFLCG4OTOWRF2R5PAMSCWZ32NLJ` |
| Default reward token | Testnet USDC asset `USDC:GBREHRWVVFSDONHUV6RU6TLWJSUF5YJNI2CSMUO3EZWYONEO2HX4CMRW`, Stellar Asset Contract `CAXJIGGVNQRUDNEBWL5PRYENFCGLXSDS4GSS7KU36K7R6RQGBJVCRYQF` |
| Contract deploy tx | `3d8b79c8195ec983556ef344c3f2a7fb3804528cf1e8dd4d7ff7ad0e9f76b35d` |
| WASM upload tx | `28270daeb9158b9369e7a119b5aaa6c9881e602b32ad461a5105c67d372af735` |
| Live flow: `create_task_for_owner` (task 0, 1 USDC) and Freighter-signed `cancel` | create `fcc5254ee52c7a722769ba5a450250508d00ef3a8df8b2edd0bbe9aefb03da7e` · refund `bebc0b2016637930a029ae3f43ee3fac8dd4ec9eb5d3a7b047458c50d55825e3` |
| Live flow: `create_bounty` (task 1, 1 USDC), `set_worker`, `submit_proof` | create `63e30679f10685f2b0889f648bd2d8deeb36fd8f06a205ec713c3d124ca69780` · proof `163081526b93fd24407a6ef5acd11e2b3a11a31d5deda58682297b86414b5668` |
| Live flow: `create_task` (task 2, 1 USDC), proof, operator `approve` | create `7a6297ed8b92793150c4a123ef446278a471249ecf93930a61c914b757e71b2e` · proof `fb660aa61bee1235b49ee92b4863300215e917ef66800b52001720ab1c529add` · release `c4b27621bf9c0cf63fd73ebc8479b6089ba3944540b6594f232fc7d5328d140e` |
| Live flow: `create_task` holding 2 USDC in escrow (task 3) | `89f4aff0b6e226e9ea6df40032d51ec7a1e61a96e391a951ad0b31e773556d53` |
| Live proof receipt (task 2, verified on-chain) | <https://cairn.cairn-planner.workers.dev/proof/xavbh3zx5qfmwf86/xavbh3zx5qfmwf86-m1-t3> |

Proof hashes recorded on-chain:
`8c6450c0f67c8fafeb03d89d3babce6eec1da3f6aac40f48ca51e897101935f7`
(task 1, proof submitted) and
`8b7200a4a478c4d0b642bf28e5e9f00bdcd7f172130c76a4440918422913dc8d`
(task 2, released). Both are SHA-256 of the trimmed completion note. Current
balances: worker `GBSCYJTMEQ3SFD2AWFF6GYYOUFMPF6L4MYTSI77SYHHAE35OQ4EXV3VO`
holds 1 USDC, operator holds 919 USDC, and the escrow contract holds 3 USDC
(1 USDC proof submitted on task 1 plus 2 USDC funded on task 3). The reward
token is a test USDC asset that we issued for this demo (code `USDC`), not
Circle's USDC. To use Circle's testnet USDC or another asset, pass that token's
Stellar Asset Contract when funding, or deploy the escrow again with a different
default token.

**Status, stated plainly:** the new contract is deployed on Stellar testnet, the
Worker is deployed at <https://cairn.cairn-planner.workers.dev> with
`STELLAR_ESCROW_SECRET` set in Cloudflare and the contract ID in
`wrangler.toml`. On 17 December 2026 we ran the deployed site in headless
Chromium at a 390 × 844 mobile viewport with local Nimiq-compatible test signers
and a Freighter-compatible test signer backed by a real funded Stellar testnet
keypair. This exercised the rendered UI, Worker, contract, and public pages, but
not the real Nimiq Pay mobile app or the Freighter browser extension UI. The
run covered: plan and team creation; funding 1 USDC with a Freighter-compatible
owner key and refunding it with a Freighter signature; funding an open bounty,
claiming it as an Editor with a Stellar address, and submitting proof; funding
an assigned task to a funded worker wallet with the test USDC trustline,
submitting proof, approving it, and releasing 1 USDC; opening the public proof
receipt and seeing **Verified on Stellar testnet**; confirming the usage page
counted escrow rewards (4 funded, 2 proofs submitted, 1 released, 1 USDC
released during the test); and checking zero horizontal overflow and no console
errors. The test team `xavbh3zx5qfmwf86` and its proof receipt link remain for
inspection.

### What works now

- **Escrow contract:** assigned creation (`create_task`, `create_task_for`, `create_task_for_owner`, `create_task_from_owner`), open bounty creation (`create_bounty`, `create_bounty_from_owner`), `set_worker`, `submit_proof` with a claim deadline, owner-signed `approve` and `cancel`, deadline `claim`, per-task token, and `get_task` reads. 20 contract tests cover owner and operator auth, owner-funded task and bounty creation, paying only once, one proof per task, refund only before proof, bounty worker assignment, deadline claims, per-task tokens, and unknown tasks.
- **Worker:** calls the contract through `@stellar/stellar-sdk` on Soroban testnet RPC. It supports Freighter preparation and signed submission for owner-funded creation, approve, and refund (with a stored prepared-hash check), operator fallback, open bounty claims, proof deadlines, per-task tokens, token/operator status, public proof receipts, public escrow and delivery history indexes, AI reward suggestions, usage events, and clear trustline/state errors.
- **Task board and sheets:** show reward status badges, escrow links, claim deadlines, open bounty claim buttons, claim-after-deadline buttons, low-balance warnings, Freighter connection status, optional token address, trustline setup help, pre-claim trustline warnings, an AI reward planner, and public proof receipt, escrow, and delivery history pages.
- **Live testnet flows (deployed site, mobile viewport):** see the plain status paragraph above and the transaction table. The flows covered Freighter-signed refund, open bounty funding and proof, assigned reward release after approval, public receipt verification, usage counts, and a no-trustline claim warning that blocked the claim before any request was sent.
- **Checks that pass:** `npm run check` (typecheck, tests, secret scan, dependency audit, build), `npm run test:e2e`, and contract `cargo test` (20 tests) plus the WASM release build. CI runs the contract tests and release WASM build on every pull request, prints the WASM SHA-256 hash in the job summary, and uploads the WASM as an artifact.
- **Original Cairn features:** plans, Today, Track, team workspaces, sign-in, and public shares still work as before. Existing NIM reward records still display.

### What is unfinished

- **Real device and real wallet UI.** The live test used headless Chromium with local Nimiq-compatible test signers and a Freighter-compatible test signer, not a physical phone in Nimiq Pay and not the real Freighter browser extension. Use [the demo pack and rehearsal checklist](docs/demo-script.md) before the demo video.
- **Owner-funded escrow is ready for the Worker switch.** Testnet contract `CDB6PESU45KTWKSOF7M5MXH4OZUN4LKV3WCYMHS5TN4XOP22RT6DVLOB` has both owner-funding methods and passed assigned reward, bounty deadline-claim, and owner refund flows. The Worker now uses each reward's stored `contractId`, so old tasks stay on old contract `CBN3M5LL3KOMMT7KQQW5MYJYET5YIKPAFSUV5KEVKEQJ2GX3FLW3YG6X`. The deployed Worker still points to the old contract with `STELLAR_OWNER_FUNDING_READY=0`; follow [the rollout plan](docs/owner-funded-escrow-rollout.md) to switch safely. Until then the live Worker keeps using the operator funder.
- **Operator fallback remains.** The Worker still holds one Stellar service key for operator-funded tasks, assigning bounty workers, recording proofs, deadline claims, and fallback approvals/refunds. Users can own and sign approvals/refunds with Freighter, and owner-funded escrow removes the operator from funding.
- **Open bounties are team-level.** Any Editor in the team workspace can claim a funded unassigned task. There is no public cross-team bounty marketplace.
- **Test artifact.** The live open bounty (on-chain task 1) stayed in `ProofSubmitted` because its random test worker wallet had no USDC trustline. The Worker now explains this case clearly, and a separate task with a funded trustline wallet released successfully. The two remaining test teams are listed in [the demo pack](docs/demo-script.md#test-data-cleanup); four old synthetic test teams were deleted from the deployed store.
- **Deadline claim and custom token coverage.** Deadline claim and per-task token paths pass contract tests and Worker unit tests; the live run did not wait out a 14-day deadline or pay a second asset.
- **Funding the operator** is manual while owner-funded escrow is off. The operator account must hold testnet USDC (and a trustline for the asset) before operator-funded rewards can be sent. The Team panel's testnet-only **Get test funds** helper adds XLM and 10 test USDC to an owner's connected Freighter wallet after the owner adds the test USDC trustline; the trustline itself still needs the owner's signature in Freighter. The operator key is stored locally in `cairn/.stellar/` (gitignored). Back it up with `scripts/backup-operator-key.sh` and follow the [key backup and recovery steps](contracts/task-escrow/README.md#key-backup-and-recovery).
- **Older docs and four planner screenshots** still describe the original Nimiq-only build. The social card, escrow board, proof receipt, privacy copy, and main docs now describe the Stellar escrow.
- **Contract limits.** Not audited, testnet only, task IDs are a counter from 0, no delete, and task storage has a ~30-day TTL unless touched. The scheduled Worker maintenance touches open tasks every 14 days while the cron trigger runs. See [known limits](contracts/task-escrow/README.md#known-limits).

### How to run

```sh
# 1. App and Worker checks (from the repo root)
npm install
npm run dev          # UI at http://localhost:5173
npm run typecheck
npm test             # 120 tests
npm run test:e2e     # 7 Playwright tests (run npx playwright install chromium first)
npm run build

# 2. Escrow contract
cd contracts/task-escrow
cargo test                                   # 20 tests
cargo build --target wasm32v1-none --release # writes target/wasm32v1-none/release/task_escrow.wasm
```

To run the full local Worker, copy `.dev.vars.example` to `.dev.vars`, add a
Gemini key, then run `npm run build` and `npm run worker:dev`. Add
`STELLAR_ESCROW_CONTRACT` and `STELLAR_ESCROW_SECRET` in `.dev.vars` to try
rewards. Without them, funding a reward returns `escrow_failed` (HTTP 503).

To deploy the escrow to Stellar testnet, follow the steps in
[`contracts/task-escrow/README.md`](contracts/task-escrow/README.md#deploy-to-testnet).
For a contract switch on an existing deployment, follow
[`docs/owner-funded-escrow-rollout.md`](docs/owner-funded-escrow-rollout.md).
Existing rewards keep their stored contract ID. Set `STELLAR_ESCROW_CONTRACT`
in `wrangler.toml` only after the compatibility Worker is live, and set
`STELLAR_OWNER_FUNDING_READY=1` in the same deploy. Set the operator secret with:

```sh
wrangler secret put STELLAR_ESCROW_SECRET   # operator secret key (testnet only)
```

`STELLAR_RPC_URL` defaults to `https://soroban-testnet.stellar.org`.

Keep an encrypted backup of the operator key off this machine. See
[key backup and recovery](contracts/task-escrow/README.md#key-backup-and-recovery).

## Licence

MIT — see [LICENSE](LICENSE).

Originally built for the [Nimiq Mini Apps Competition](https://miniappscompetition.com).
Updated for [Stellar Hacks: Full Orbit](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail), December 2026.
