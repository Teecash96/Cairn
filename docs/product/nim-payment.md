# Legacy NIM credit ledger

## Product rule

Cairn plans and planner refinements are free. A signed Nimiq wallet session is
required for AI requests and protected team access. Cairn has no donation or
support checkout.

## Compatibility rule

1. Existing ledger balances and receipt protections remain available for
   backwards compatibility.
2. They are never required to generate or refine a plan.
3. New user-facing rewards use the Stellar USDC escrow contract. Direct NIM
   rewards are legacy from the original build and are no longer created.
4. Local payment trust is allowed only on a local host and must never be
   enabled in production.

## Nimiq integration

Nimiq Pay is used for wallet authentication. Direct teammate rewards in NIM were
part of the original build and are legacy now. New task rewards use the Soroban
escrow contract on Stellar testnet (see `contracts/task-escrow/README.md`). The
Nimiq Mini App template gives builders a concrete NIM checkout, confirmation,
and recovery journey to adapt in their own projects. USDT is not part of this
release.

## Release checks

Test free generation and refinement with an authenticated wallet. Separately,
use two test wallets and a funded Stellar testnet operator to verify a small
escrow reward flow on testnet: fund an assigned reward and a bounty, refund a
Freighter-owned reward, submit proof, approve or claim, confirm the token reaches
the worker's Stellar address (with a trustline for classic assets), and check
the public proof receipt and usage counts. Automated QA uses testnet only and
never moves real funds.
