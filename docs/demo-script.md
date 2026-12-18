# Cairn demo pack and real-wallet rehearsal

Use this pack before recording the submission video or giving judges a live walkthrough.

## What is already verified in headless Chromium

These paths ran on the deployed site at a 390 × 844 viewport with local test signers:

- Plan generation and team creation.
- Assigned reward funding, proof submission, owner approval, and release.
- Freighter-signed refund with a test signer.
- Open bounty funding, bounty claim, and proof submission.
- Trustline warning and disabled funding or claim button before any transaction.
- Public proof receipt verification and usage counts.

## Real-wallet rehearsal checklist

Run these on the real targets before recording. Headless tests do not replace them.

### 1. Nimiq Pay on a physical phone

1. Open the deployed site in Nimiq Pay.
2. Connect a real Nimiq wallet.
3. Generate a plan and create a team workspace.
4. Add a second real Nimiq wallet as an Editor.
5. Assign a task and open the invite link as the Editor.
6. Submit a completion note and approve it as the owner.

Check: no horizontal overflow, the wallet signature dialog appears only on the chosen action, and the team board loads after the signature.

### 2. Freighter on a desktop browser

1. Install or unlock Freighter and switch to Stellar testnet.
2. Confirm the owner wallet holds testnet USDC and a little testnet XLM.
3. Connect Freighter from the Team tab.
4. Fund an assigned reward with the worker wallet's Stellar address.
5. Submit proof as the Editor, then approve the proof as the owner.
6. Open the proof receipt and check **Verified on Stellar testnet**.
7. Refund a second funded reward before proof.
8. Add a worker wallet without a USDC trustline and confirm the trustline warning blocks funding.

Check: every transaction is signed in Freighter, never in the Cairn Worker, and the page shows the transaction hash.

### 3. Open bounty with a no-trustline wallet

1. Fund an open bounty on an unassigned task.
2. Open the team link as an Editor.
3. Choose **Claim bounty**.
4. Enter a Stellar address without a USDC trustline.
5. Confirm the warning appears and **Claim bounty** stays disabled.
6. Confirm no claim request is sent and the task stays unassigned.
7. Use a wallet with a trustline, then confirm the button enables.

### 4. Remaining live checks

- Full 14-day deadline wait on the live site (a short-deadline testnet claim passed, and the contract unit test covers the path).
- A reward paid in a second Stellar asset (contract unit test covers the path).
- Owner-funded escrow through the live site with Freighter (the new testnet contract and Worker functions passed with test keys; follow [the rollout plan](owner-funded-escrow-rollout.md) to switch the live Worker).

## Two-minute demo outline

**0:00–0:20 — Problem.** Good ideas die in chat threads. Teams need a plan, owners, proof, and payment in one loop.

**0:20–0:45 — Plan and team.** Open Cairn, show Today, Track, and a protected team workspace. Add an Editor.

**0:45–1:15 — Fund and work.** Fund an open bounty or assigned task. Show the trustline pre-check, the Stellar escrow transaction, and the Editor claiming or submitting proof.

**1:15–1:40 — Approve and prove.** Sign the approval in Freighter. Show the release transaction and open the public proof receipt. Show the new `/escrow` page and builder history.

**1:40–2:00 — Why it matters.** Point to the public usage page, the AI reward planner, wallet inbox reminders, and the non-custodial owner-funding path. Close on the live app URL.

## Judge test script

1. Open <https://cairn.cairn-planner.workers.dev/>.
2. Review `/usage`, `/escrow`, and the proof receipt linked from the README.
3. Open a sample plan without a wallet.
4. For a full write test, connect a Nimiq wallet, create a team, and add a second wallet as Editor.
5. Fund a task or open bounty from the owner view.
6. Submit proof from the Editor view, approve as owner, and verify the receipt.

## Test data cleanup

On 17 December 2026, four old synthetic "Trustline live check" teams were deleted from the deployed store. Two test teams stay for inspection:

- `xavbh3zx5qfmwf86` has the proof receipt linked from the main README and the stuck test bounty (on-chain task 1).
- `zk3hunbak68za2f5` has the open bounty used for the no-trustline claim check (on-chain task 4).

The small testnet escrows stay on-chain; deleting a team workspace does not move escrowed funds. To remove any other test team, sign in as its owner and use **Delete team workspace** in the Team tab.
