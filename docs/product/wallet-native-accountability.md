# Wallet-native teammate accountability

## Product promise

Cairn teams need no account registration. There are no email addresses,
usernames, passwords, profiles, or signup forms. A teammate needs only a Nimiq
wallet address. That address is the person's identity, team permission, task
assignee, and completion signer. Task rewards pay a Stellar token to a Stellar
address recorded for the worker. An owner can also connect Freighter to own a
task and sign approvals and refunds with their own Stellar wallet.

The protected team link is only a locator. It grants no access by itself. On
every protected request, Cairn verifies a short-lived signature from the wallet
address that the owner added to the team.

## What works now

- The landing screen lets a person select a Nimiq wallet before creating anything.
- Wallet selection and one-time signature verification are separate actions.
- The owner adds a Nimiq wallet address as a Viewer or Editor.
- The teammate opens the protected link, selects that wallet, and signs the
  one-time message without creating a plan.
- Editors update the shared Track board; Viewers can follow progress.
- The connected wallet discovers its protected team routes on any device.
- Routes gives that wallet one action inbox across assigned work, owner reviews,
  ready rewards, blocked milestones, reward history, and signed team activity.
- The owner assigns each task to one Editor wallet.
- An assignee submits completion proof; the owner approves it or returns it.
- A signed activity feed records protected changes and server timestamps.
- The owner can fund a reward on an open task assigned to an Editor, or as an
  open bounty on an unassigned task. Any Editor can claim an open bounty and add
  their Stellar address.
- The Worker holds the reward in a Soroban escrow contract on Stellar testnet
  through one Stellar service account (the operator), with optional user
  ownership through Freighter.
- When the assignee submits proof, the Worker records the SHA-256 proof hash and
  a claim deadline on-chain. When the owner approves, the contract releases the
  token to the worker's recorded Stellar address. After the deadline, anyone can
  trigger a claim that pays the recorded worker. Before proof, the owner can
  refund the funder.
- For user-owned rewards, the owner signs approve and refund transactions in
  Freighter; the Worker prepares the transaction and verifies the prepared hash
  before submitting. The operator cannot send escrow funds to any other address.
- Released rewards have a public `/proof/<teamId>/<taskId>` receipt. The usage
  dashboard counts escrow rewards funded, proofs submitted, releases, and USDC
  released.
- Legacy direct NIM rewards from the original build remain visible as history.

## Accountability workflow

### Wallet action inbox

After signature verification, Cairn loads the public Track projection for every
team available to the wallet. It combines that protected data with the personal
routes on the current device. No email, profile, or Cairn account is created.

The inbox is role-aware. Editors see unfinished tasks assigned to their wallet
and any work returned for changes. Owners see proof waiting for approval and
approved tasks whose USDC escrow reward is ready to release. Everyone can see
relevant blockers, rewards for their wallet (USDC escrow or legacy NIM), and
recent signed activity. Opening
an item takes the user to its route; permission is checked again by the Worker.

### 1. Wallet assignment

The owner assigns a task to one current team wallet. Track shows the shortened
wallet address on the board, timeline, and task editor. Removing a member must
first unassign or transfer that member's open tasks.

### 2. Signed activity history

Each protected tracker change records the authenticated wallet address, action,
task, and server timestamp. The history uses simple statements such as:

- `NQ… started “Publish the landing page”.`
- `NQ… submitted “Publish the landing page” for approval.`
- `Owner approved the completion.`
- `Owner funded 25 USDC for “Publish the landing page”.`
- `Owner released 25 USDC to the teammate's Stellar address.`
- Legacy example: `Owner sent 2 NIM to NQ… for the completed task.`

The log must not expose private wallet data beyond addresses already visible to
team members. It must never include a private key, seed phrase, email address,
or device identifier.

### 3. Completion approval

An assignee submits a task as complete. The task enters **Pending approval**.
The owner can approve it or return it with a short reason. Only approval changes
the task to **Done** and enables its reward action.

### 4. Reward integrity

For a standard reward, the recipient comes from the task assignment and the
Stellar address the owner records for that teammate, not from an open recipient
field. For an open bounty, any Editor in the team can claim the task and records
their own Stellar address for the reward. The server verifies that:

- the task is assigned to a current member (or was a funded unassigned bounty claimed by an Editor) and not yet done or approved;
- the task has no prior reward;
- the Worker's Stellar call succeeded, so the escrow task exists and the token is
  held by the contract;
- the worker submitted the completion proof before approval;
- the owner approved the work, or the claim deadline passed and the recorded
  worker triggered a claim; and
- the contract released the reward once, only to the recorded worker Stellar
  address.

The completed task then shows the assignee, approval, USDC amount, escrow
status, and transaction hashes together. Legacy NIM rewards keep their original
proof display.

## Privacy boundary

The team workspace continues to contain Track fields only. The private PRD,
flow, Build summary, notes, priorities, and dependency details stay on the
owner's device. Activity history is stored only for the protected team and is
available only to authenticated members. A public proof receipt is opt-in by
sharing its link and shows team name, milestone and task text, amount, worker
Stellar address, proof hash, escrow task ID, and transaction hashes; it never
shows Nimiq team wallets or the completion note.

## Acceptance criteria

- A teammate joins with a Nimiq wallet address only; no signup form exists.
- A verified wallet can see its cross-route work without first creating a plan.
- The owner can assign each task to one current member.
- An authenticated member cannot submit another wallet's assigned task.
- Completion requires owner approval before a funded reward can be released, unless the claim deadline passes and the recorded worker claims it.
- The approve action is blocked while the reward is only funded.
- A user-owned reward can only be approved or cancelled with the owner's Stellar signature.
- Every team mutation shows which authenticated wallet made it.
- Escrowed USDC can go only to the Stellar address recorded for the assigned teammate, and each reward is recorded once.
- Removing a member cannot leave an unowned open task or erase reward proof.
- Viewer, Editor, and Owner permissions remain enforced on the server.
- No private plan fields cross the team boundary.
