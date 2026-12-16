# Cairn architecture

The browser keeps the private working plan. The Worker provides signed-wallet
sessions, free rate-limited AI actions, explicit sharing, USDC escrow rewards
for teammates on Stellar testnet, and protected team Track data.

```mermaid
flowchart TD
  A["Nimiq Pay or browser"] -->|"Vue app and local plan"| B["Cairn Worker"]
  A -->|"Wallet login (signed challenge)"| C["Nimiq wallet"]
  B -->|"Generation and refinement"| D["Google Gemini"]
  B -->|"USDC escrow calls (operator account)"| H["Stellar testnet RPC and task-escrow contract"]
  B -->|"Legacy NIM transaction lookup"| E["Nimiq RPC"]
  B -->|"Sessions, shares, team Track"| F["Cloudflare KV"]
  B -->|"Receipts, team writes, keyed usage counts"| G["SQLite Durable Objects"]
```

## Trust boundaries

- The wallet signs Nimiq login challenges. Cairn never receives a Nimiq private key. For legacy NIM rewards, the owner's Nimiq wallet signed the payment directly.
- USDC rewards use one Stellar service account (the operator) held in an encrypted Worker secret. The Worker checks the Nimiq wallet session and team role before each contract call. The operator can release escrow funds only to the recorded worker address, or refund them to itself before a proof is recorded.
- The browser stores the full private plan, check-ins, build journal, validation
  experiments, release draft, and private Track metadata in local storage.
- Gemini receives idea or plan text only for the AI action the user requests. An
  explicit progress replan also sends a compact check-in summary, task status,
  task due dates, and milestone blocker state. It does not send the full journal
  or private tracker metadata.
- The Stellar testnet RPC receives the worker address, the reward amount, and the proof hash (and the operator's signed transaction) for each escrow action. The completion note stays off-chain.
- The Nimiq RPC receives a public transaction lookup during legacy NIM reward verification.
- Public shares and protected team workspaces are explicit server-side snapshots.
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

The Soroban contract in `contracts/task-escrow` holds each USDC reward. The
Worker's `worker/escrow.ts` client calls `create_task` when an owner funds a
reward, `submit_proof` with the SHA-256 hash of the completion note when the
assignee submits work, and `approve` on owner approval. It returns the Stellar
transaction hash from RPC; the client never supplies one. The team record keeps
the escrow task ID, status (`funded`, `proof_submitted`, `released`, or
`refunded`), and transaction hashes. If recording a reward fails after the
on-chain task is created, the Worker cancels the escrow task to return the USDC.

Legacy direct NIM rewards from the original build stay valid and display as
history. The old credit ledger remains for compatibility, but there is no
donation interface.

See [Escrow contract](../contracts/task-escrow/README.md), [Legacy NIM ledger](product/nim-payment.md) and
[Credit ledger cutover](credit-ledger-cutover.md) for the operational contract.
