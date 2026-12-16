# Cairn

**Turn your app idea into work your team can finish.**

> **Stellar Hacks: Full Orbit entry (December 2026).** Cairn started as a Nimiq
> Pay mini app. For this hackathon we added Stellar USDC task rewards: a Soroban
> escrow contract that holds a teammate's reward and releases it only after the
> owner approves the proof. The old direct NIM rewards are legacy and are marked
> below. The contract is **live on Stellar testnet**, the Worker is deployed
> with it, and a full reward flow ran through the deployed site — see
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
[Release checklist](docs/release-checklist.md)

![Cairn turns a rough idea into work that ships through planning, focus, validation, collaboration, rewards, and release.](docs/screenshots/cairn-01-social-preview.png)

*The screenshots and social preview in this README are from the original Nimiq
build. The Stellar escrow reward flow uses the same task board with USDC reward
status badges.*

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
| **Reward** | **Stellar (hackathon):** the owner funds a USDC reward into a Soroban escrow contract; the contract releases it to the teammate's Stellar address on approval. **Legacy (original build):** direct NIM rewards for approved work |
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

**Stellar (USDC escrow):** the owner funds a reward on an assigned task that is
not done or approved yet. The Worker locks the USDC in the escrow contract and
records the contract task ID and transaction hash on the task. The task cannot
be approved while the reward is still just funded. The worker submits completion
proof; the Worker records the SHA-256 hash of the trimmed note on-chain. When
the owner approves, the Worker calls the contract, and the contract pays the
USDC to the teammate's Stellar address. The task board shows **In escrow**,
**Proof submitted**, **Released**, or **Refunded**, with a link to
stellar.expert testnet.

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
4. `/thank-you` is a simple completion page for links and demos.
5. Unknown routes show a branded 404 page.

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
repeat use, successful planning actions, team work, and confirmed rewards. The
dashboard counts only legacy direct NIM rewards; it does not count Stellar
escrow rewards yet. Failed or rejected actions do not increase the product
counts.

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
| A Stellar reward address and a USDC reward amount | Cairn's server, which calls the Stellar testnet RPC to create and settle the escrow task |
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

Team owners can fund a USDC reward for an assigned task before approval. The Cairn Worker holds the reward in a Soroban escrow contract on Stellar testnet (`contracts/task-escrow`). When the editor submits proof, the Worker records the proof hash on-chain. When the owner approves, the contract releases the USDC to the teammate's Stellar address. The task board shows the live escrow status: **In escrow**, **Proof submitted**, **Released**, **Refunded**.

The contract does three things:

1. `create_task(worker, amount)` moves USDC from the operator into the contract.
2. `submit_proof(task_id, proof_hash)` stores the 32-byte SHA-256 hash of the proof.
3. `approve(task_id)` pays the recorded worker address. `cancel(task_id)` refunds the operator, but only before a proof is recorded.

**Trust model:** the Worker runs one Stellar service account, the **operator**. Cairn users sign in with Nimiq wallets and have no Stellar keys, so the Worker checks the Cairn wallet session and the team role first, then signs the contract call as the operator. The operator cannot send escrow funds to any address except the recorded worker (on approve) or back to itself (on cancel). See [trust model](contracts/task-escrow/README.md#trust-model-one-operator).

### Contract ID and transactions

Deployed on Stellar testnet. Explorer links:
[escrow contract](https://stellar.expert/explorer/testnet/contract/CBOOCCWHW5AEGZ3TCENQGN4FB5GWU5YSI32BHFRSPC5ZC52YJIOAZMAI) ·
[deploy tx](https://stellar.expert/explorer/testnet/tx/00842e038eae2ba6fd8a154611d6d838087d28f9f230a6d29e9fa50533423843).

| Item | Value |
| --- | --- |
| Escrow contract (Stellar testnet) | `CBOOCCWHW5AEGZ3TCENQGN4FB5GWU5YSI32BHFRSPC5ZC52YJIOAZMAI` |
| Operator address | `GDHFWUPWACXCOCVF4JKCEUKKWDSWRLFLCG4OTOWRF2R5PAMSCWZ32NLJ` |
| Reward token | Testnet USDC asset `USDC:GBREHRWVVFSDONHUV6RU6TLWJSUF5YJNI2CSMUO3EZWYONEO2HX4CMRW`, Stellar Asset Contract `CAXJIGGVNQRUDNEBWL5PRYENFCGLXSDS4GSS7KU36K7R6RQGBJVCRYQF` |
| Worker test address | `GAHFFUHBXJD6NRZCADYGEPDKYPGQHZYKTVHVLH2TD3WATHWHVRLLSM56` |
| Contract deploy tx | `00842e038eae2ba6fd8a154611d6d838087d28f9f230a6d29e9fa50533423843` |
| Mint 1,000 test USDC to operator (setup) | `f982279c5d522f6d245167e4d8b27318739341b76cb7d0de566c569b3a4d3a85` |
| `create_task` tx (task 0, 25 USDC) | `27222c845bb42ed276c1a250c13f06b050a4b18a9332b152591b48327d554162` |
| `submit_proof` tx | `3dccbd01f23fbcda7f6f0f03987e3a3b300d54e792c8894a3cf92dcb8fb5922b` |
| `approve` tx | `4c20c589bd32cb334cc9a7fee7acbe2fa8c76a6e3f97ceb64ef65f170adb1383` |
| `create_task` tx via deployed site (task 1, 10 USDC) | `ad9bfc6febabddead9185fd7ea0292bcacb848f3c14071bfb03efadd7b4ca301` |
| `submit_proof` tx via deployed site | `8a58f9b1d0f5a5b3ea0cf7ec3d5d7210be6daaff8a70173107d1c8b336fb8c87` |
| `approve` tx via deployed site | `de5982b28f5dbb91893b971cc62a457a9b6d564bfa6bcf91c728748d06c069c6` |

Proof hashes recorded on-chain:
`9474e288687403ee9ca593dfc9b85f7295be8b8c3f396764988935e845a3eec6`
(task 0) and
`8eb5141391b4bf382c849c0bc8261af6a800e0969746313772c4927205946550`
(task 1), both SHA-256 of the trimmed completion note. After approval, both
tasks have status `Released` (2). Current balances: worker 35 USDC, operator
965 USDC, escrow contract 0 USDC. The reward token is a test USDC asset that
we issued for this demo (code `USDC`), not Circle's USDC. To use Circle's
testnet USDC, deploy the escrow again with the official USDC Stellar Asset
Contract as the token.

**Status, stated plainly:** the contract is deployed on Stellar testnet, the
Worker is deployed at <https://cairn.cairn-planner.workers.dev> with
`STELLAR_ESCROW_SECRET` set in Cloudflare and the contract ID in
`wrangler.toml`. Two live flows have run: task 0 (25 USDC) locally through
`worker/escrow.ts`, and task 1 (10 USDC) through the deployed site with two
signed Nimiq test wallets (owner and editor). The deployed Worker created a
team, assigned the task, funded the reward, the editor submitted proof, the
owner approved, and the USDC was released. The test team was deleted after
the run; the on-chain transactions remain.

### What works now

- **Escrow contract:** create, submit proof, approve, cancel, and read back a task. Tests cover the operator check (wrong signer fails), paying only once, one proof per task, refund only before proof, and unknown tasks.
- **Worker:** calls the contract through `@stellar/stellar-sdk` on Soroban testnet RPC. `POST /api/team/:teamId/rewards` calls `create_task`; `submit` calls `submit_proof` with the proof hash; `approve` calls `approve`. If the on-chain call fails, the Worker returns `escrow_failed`.
- **Task board:** shows reward status badges and links to stellar.expert testnet. Owners can fund a reward only on an assigned task that is not done or approved. The approve action is blocked while the reward is only funded.
- **Live testnet flow (local):** task 0 held 25 USDC, the proof hash was recorded, approval paid the worker, and the escrow balance went back to 0. Run with the Worker's own `createEscrowTask`, `submitEscrowProof`, and `approveEscrowTask` functions.
- **Live testnet flow (deployed site):** task 1 (10 USDC) ran end to end through the deployed Worker's HTTP API at <https://cairn.cairn-planner.workers.dev>. A signed owner wallet funded the reward; a signed editor wallet submitted proof; the owner approved. `get_task(1)` shows `Released` and the worker balance rose by 10 USDC.
- **Checks that pass:** `npm run check` (typecheck, 99 tests, secret scan, dependency audit, build), `npm run test:e2e` (7 Playwright tests), `wrangler deploy --dry-run`, and contract `cargo test` (14 tests) plus the WASM release build. Both passed in GitHub Actions on the merged PRs.
- **Original Cairn features:** plans, Today, Track, team workspaces, sign-in, and public shares still work as before. Existing NIM reward records still display.

### What is unfinished

- **UI not clicked through in a browser.** The deployed API flow was tested with signed test wallets and a script, not by clicking the reward sheet and status badges in the app. Those changes pass type checks and tests, but we did not view them in a browser.
- **Operator custody.** The Worker holds one Stellar secret key for all teams. Users do not sign Stellar transactions. Per-user Stellar wallets are the next step.
- **Funding the operator** is manual. The operator account must hold testnet USDC (and a trustline for the asset) before rewards can be funded. There is no faucet or on-ramp in the app. The operator key is stored locally in `cairn/.stellar/` (gitignored). Back it up with `scripts/backup-operator-key.sh` and follow the [key backup and recovery steps](contracts/task-escrow/README.md#key-backup-and-recovery).
- **Legacy Nimiq screenshots and older docs.** The screenshots above, the social card, and some older docs still describe the Nimiq-only build. The public pages, privacy policy, and main product docs now describe the Stellar escrow. The usage dashboard does not count Stellar escrow rewards yet.
- **Contract limits.** Not audited, testnet only, one token per deployment, task IDs are a counter, no delete function. See [known limits](contracts/task-escrow/README.md#known-limits).

### How to run

```sh
# 1. App and Worker checks (from the repo root)
npm install
npm run dev          # UI at http://localhost:5173
npm run typecheck
npm test             # 99 tests
npm run test:e2e     # 7 Playwright tests (run npx playwright install chromium first)
npm run build

# 2. Escrow contract
cd contracts/task-escrow
cargo test                                   # 14 tests
cargo build --target wasm32v1-none --release # writes target/wasm32v1-none/release/task_escrow.wasm
```

To run the full local Worker, copy `.dev.vars.example` to `.dev.vars`, add a
Gemini key, then run `npm run build` and `npm run worker:dev`. Add
`STELLAR_ESCROW_CONTRACT` and `STELLAR_ESCROW_SECRET` in `.dev.vars` to try
rewards. Without them, funding a reward returns `escrow_failed` (HTTP 503).

To deploy the escrow to Stellar testnet, follow the steps in
[`contracts/task-escrow/README.md`](contracts/task-escrow/README.md#deploy-to-testnet).
Then set `STELLAR_ESCROW_CONTRACT` in `wrangler.toml` and run:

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
