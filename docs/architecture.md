# Cairn architecture

The browser keeps the private working plan. The Worker provides signed-wallet
sessions, free rate-limited AI actions, explicit sharing, USDC escrow rewards
for teammates on Stellar testnet, and protected team Track data.

```mermaid
flowchart TD
  A["Nimiq Pay or browser"] -->|"Vue app and local plan"| B["Cairn Worker"]
  A -->|"Wallet login (signed challenge)"| C["Nimiq wallet"]
  B -->|"Generation and refinement"| D["Google Gemini"]
  B -->|"USDC escrow calls (operator and user-signed)"| H["Stellar testnet RPC and task-escrow contract"]
  B -->|"Legacy NIM transaction lookup"| E["Nimiq RPC"]
  B -->|"Sessions, shares, team Track"| F["Cloudflare KV"]
  B -->|"Receipts, team writes, keyed usage counts"| G["SQLite Durable Objects"]
```

## Trust boundaries

- The wallet signs Nimiq login challenges. Cairn never receives a Nimiq private key. For legacy NIM rewards, the owner's Nimiq wallet signed the payment directly.
- USDC rewards use one Stellar service account (the operator) held in an encrypted Worker secret, plus optional user ownership through Freighter. The Worker checks the Nimiq wallet session and team role before each contract call. For user-owned rewards, the contract checks the user's Stellar signature on approve and cancel. The operator can release escrow funds only to the recorded worker address (approve or deadline claim), or refund the funder before a proof is recorded.
- The browser stores the full private plan, check-ins, build journal, validation
  experiments, release draft, and private Track metadata in local storage.
- Gemini receives idea or plan text only for the AI action the user requests. An
  explicit progress replan also sends a compact check-in summary, task status,
  task due dates, and milestone blocker state. It does not send the full journal
  or private tracker metadata.
- The Stellar testnet RPC receives the worker address, task owner address, token contract, reward amount, proof hash, claim deadline, and signed transaction for each escrow action. The completion note stays off-chain. Freighter receives the unsigned approve or refund transaction from the Worker and returns it signed; Cairn never sees the user's Stellar secret key.
- The Nimiq RPC receives a public transaction lookup during legacy NIM reward verification.
- Public shares and protected team workspaces are explicit server-side snapshots. Released rewards have an explicit public proof receipt page at `/proof/<teamId>/<taskId>` that shows team name, task text, amount, worker Stellar address, proof hash, escrow task ID, and transaction hashes. The completion note stays private.
- Team members receive Track fields only. They do not receive the PRD, flow, Build
  summary, private notes, priorities, or dependency details.
- The usage ledger hashes signed wallet addresses with a private HMAC key inside
  the Durable Object. It stores no raw wallet address, plan content, task text,
  IP address, balance, or browser fingerprint. Its public endpoint returns
  aggregate counts only.

## Usage evidence

`UsageLedger` is one globally named SQLite Durable Object. That single writer
keeps distinct-wallet and action counts exact under concurrency. Its HMAC key is
generated and retained inside Durable Object storage; it is not a repository or
deployment secret. Successful Worker handlers record semantic events after the
underlying action completes. The public `GET /api/usage` endpoint exposes only
the aggregate contract rendered at `/usage`.

See [Usage evidence](product/usage-evidence.md) for metric definitions and the
privacy model.

## Reward and legacy payment state

The Soroban contract in `contracts/task-escrow` holds each reward. The Worker's
`worker/escrow.ts` client creates assigned tasks or open bounties, records the
worker for a claimed bounty with `set_worker`, calls `submit_proof` with the
SHA-256 hash of the completion note and a claim deadline, and calls `approve`,
`cancel`, or deadline `claim`. It returns each Stellar transaction hash from RPC;
the client never supplies one. The team record keeps the escrow task ID, token,
owner address, status (`funded`, `proof_submitted`, `released`, or `refunded`),
claim deadline, and transaction hashes. If recording a reward fails after the
on-chain task is created, the Worker cancels the escrow task to return the token.
When a reward has a user owner address, the Worker prepares an unsigned action,
the user signs it with Freighter, and the Worker verifies the prepared hash
before submitting. Otherwise the operator is the fallback signer.

Legacy direct NIM rewards from the original build stay valid and display as
history. The old credit ledger remains for compatibility, but there is no
donation interface.

See [Escrow contract](../contracts/task-escrow/README.md), [Legacy NIM ledger](product/nim-payment.md) and
[Credit ledger cutover](credit-ledger-cutover.md) for the operational contract.
