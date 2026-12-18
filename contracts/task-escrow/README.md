# Task Escrow

A Soroban contract for task rewards on Stellar. It holds a reward and releases it only after a proof hash is recorded and the task owner approves, or to the recorded worker after a claim deadline.

Built for Cairn, for the Stellar Hacks: Full Orbit hackathon.

## What it does

1. The operator funds a task with a token (USDC by default). The reward moves from the operator into the contract. A task can be assigned to a worker at once, or opened as a bounty with no worker.
2. For an open bounty, the operator assigns a worker with `set_worker` while the task is still funded and has no proof.
3. The operator records a SHA-256 hash of the worker's proof and a Unix claim deadline. The proof stays off-chain.
4. The task owner approves the proof. The contract sends the reward to the task's worker address. If the owner does not approve before the deadline, anyone can call `claim` and the contract pays the recorded worker.
5. Before any proof is recorded, the task owner can cancel the task and refund the funder.

The contract takes no fee and holds no private keys.

## Trust model

Cairn users sign in with Nimiq wallets. They can also connect Freighter to own a task and sign approvals and refunds with their own Stellar wallet.

- **Funding and proof recording:** the operator (Cairn's Worker service account) signs `create_task` variants, `create_bounty`, `set_worker`, and `submit_proof`.
- **User-owned approvals and refunds:** when the owner connects Freighter before funding, the task `owner` is the user's Stellar address and `funder` remains the operator. `approve` and `cancel` then require the user's Stellar signature. The Worker prepares an unsigned transaction, the user signs it in Freighter, and the Worker verifies the prepared hash before submitting.
- **Operator-owned tasks:** open bounties and rewards funded without Freighter have the operator as `owner`. The operator signs their approvals and refunds as a fallback.
- **Owner-funded tasks:** with a contract that includes the `*_from_owner` methods, the owner signs the funding transaction in Freighter. The reward moves directly from the owner wallet, and the owner is both `owner` and `funder`, so refunds return to the owner. The Worker keeps this path behind `STELLAR_OWNER_FUNDING_READY=1` until the updated contract is deployed.
- **Deadline claim:** `claim` can be called by anyone after the deadline, but the reward can only go to the worker recorded on the task.

The operator can move funds only out of a task:
- to that task's worker, on `approve` or `claim`; or
- back to the funder, on `cancel`, before any proof is recorded.

The operator cannot send escrow funds to any other address. The system is not fully trustless while the operator fallback remains.

## Contract interface

| Function | Auth | What it does |
| --- | --- | --- |
| `__constructor(token, operator)` | deployer | Sets the default reward token (USDC Stellar Asset Contract) and the operator. |
| `create_task(worker, amount) -> u64` | operator | Moves `amount` of the default token into the contract for `worker`. Owner and funder are the operator. Returns the task ID. |
| `create_task_for(worker, amount, token) -> u64` | operator | Same as `create_task`, with a chosen token contract. |
| `create_task_for_owner(owner, worker, amount, token) -> u64` | operator | Same as `create_task_for`, but `owner` is a user's Stellar address. Funder is the operator. |
| `create_bounty(amount, token) -> u64` | operator | Funds a task with no worker yet. Owner and funder are the operator. |
| `create_task_from_owner(owner, worker, amount, token) -> u64` | owner | Pulls the reward from the owner's Stellar wallet into escrow. Owner and funder are the owner. |
| `create_bounty_from_owner(owner, amount, token) -> u64` | owner | Creates an owner-funded open bounty. Owner and funder are the owner. |
| `set_worker(task_id, worker)` | operator | Assigns `worker` to an open bounty while it is still funded and has no worker. |
| `submit_proof(task_id, proof_hash, claim_deadline)` | operator | Stores the 32-byte proof hash and deadline. Status becomes `ProofSubmitted`. Deadline `0` disables the claim deadline. |
| `approve(task_id)` | task owner | Needs a recorded proof. Sends the reward to the recorded worker. Status becomes `Released`. |
| `cancel(task_id)` | task owner | Needs a funded task with no proof. Refunds the funder. Status becomes `Refunded`. |
| `claim(task_id)` | anyone | Needs a recorded proof and a reached deadline. Sends the reward to the recorded worker. Status becomes `Released`. |
| `get_task(task_id) -> Task` | read | Returns owner, funder, worker, amount, token, proof hash, deadline, and status. |
| `token() -> Address` | read | Returns the default reward token address. |
| `operator() -> Address` | read | Returns the operator address. |

Task status values: `Funded` (0), `ProofSubmitted` (1), `Released` (2), `Refunded` (3).

Errors: `InvalidAmount` (1), `TaskNotFound` (2), `NotTaskOwner` (3), `NotTaskWorker` (4, unused), `InvalidStatus` (5), `Overflow` (6), `WorkerNotSet` (7), `DeadlineNotReached` (8), `InvalidToken` (9), `WorkerAlreadySet` (10).

Amounts use the token's smallest unit. USDC has 7 decimals, so 25 USDC is `250000000`.

## Security rules

- Funding, bounty worker assignment, and proof recording need the operator's signature.
- Approval and refund need the task owner's signature. Deadline claim needs no signature but always pays the recorded worker.
- A task can be released once, refunded once, and take one proof.
- `set_worker` only works on a funded bounty with no worker yet.
- Status changes are saved before the token transfer.
- Task entries are kept alive for about 30 days after the last action.

## Build and test

You need Rust 1.84 or later and the `wasm32v1-none` target.

```sh
rustup target add wasm32v1-none
cargo test                                   # 20 tests
cargo build --target wasm32v1-none --release
```

The WASM file is at `target/wasm32v1-none/release/task_escrow.wasm`.

CI runs `cargo test --locked` and the release WASM build on every pull request. It prints the SHA-256 hash of the WASM to the job summary and uploads the WASM file as an artifact.

## Check a deployed contract against the source

Fetch the deployed WASM and compare its hash with a local release build:

```sh
cargo build --locked --target wasm32v1-none --release
sha256sum target/wasm32v1-none/release/task_escrow.wasm
stellar contract fetch --id <CONTRACT_ID> --network testnet --out-file /tmp/deployed-task-escrow.wasm
sha256sum /tmp/deployed-task-escrow.wasm
```

The two hashes match when the deployed bytecode comes from the same source and Rust toolchain. The same commands work on Linux with `sha256sum` or macOS with `shasum -a 256`.

## Deploy to testnet

These steps use the [Stellar CLI](https://developers.stellar.org/docs/tools/cli/stellar-cli).

```sh
# 1. Create and fund the operator identity. Its secret key goes into the Worker
#    as STELLAR_ESCROW_SECRET. Its public key is the operator address.
stellar keys generate cairn-operator --network testnet --fund

# 2. Get the token contract address for the default reward asset.
#    The current demo deployment uses a test USDC asset issued by Cairn:
#    USDC:GBREHRWVVFSDONHUV6RU6TLWJSUF5YJNI2CSMUO3EZWYONEO2HX4CMRW
#    You can use any Stellar asset, including official testnet USDC.
stellar contract id asset --network testnet \
  --asset USDC:GBREHRWVVFSDONHUV6RU6TLWJSUF5YJNI2CSMUO3EZWYONEO2HX4CMRW

# 3. Deploy the escrow with the default token address and the operator address.
stellar contract deploy --network testnet --source cairn-operator \
  --wasm target/wasm32v1-none/release/task_escrow.wasm \
  -- --token <TOKEN_CONTRACT_ID> --operator <OPERATOR_PUBLIC_KEY>

# 4. Give the operator testnet XLM for fees, a trustline for the reward asset,
#    and some of the reward token so it can fund rewards.
```

Then set these Worker values:
- `STELLAR_OWNER_FUNDING_READY` = `1` only after the deployed contract includes the owner-funding methods (default is `0`, which keeps operator funding)
- `STELLAR_RPC_URL` = `https://soroban-testnet.stellar.org`
- `STELLAR_ESCROW_CONTRACT` = the deployed escrow contract ID
- `STELLAR_ESCROW_SECRET` = the operator secret key (encrypted secret: `wrangler secret put STELLAR_ESCROW_SECRET`)
- `STELLAR_NETWORK_PASSPHRASE` = optional; defaults to the testnet passphrase

## How Cairn uses it

- `POST /api/team/:teamId/rewards/prepare` prepares an unsigned `create_task_from_owner` or `create_bounty_from_owner` transaction for the owner's Freighter wallet when `STELLAR_OWNER_FUNDING_READY=1`.
- `POST /api/team/:teamId/rewards` creates an assigned task or an open bounty on-chain. With a signed owner-funding transaction it submits that transaction; otherwise it uses the operator funder. The Worker records the task ID, token, owner address (when connected), and transaction hash on the task with status `funded`.
- `PATCH /api/team/:teamId/tasks/:taskId` with `operation: "claim-bounty"` calls `set_worker`, then assigns the task to the claiming Editor and stores their Stellar address.
- `PATCH ...` with `operation: "submit"` calls `submit_proof` with the SHA-256 hash of the completion note and the claim deadline (14 days by default).
- `POST /api/team/:teamId/tasks/:taskId/prepare` prepares an unsigned `approve` or `cancel` transaction for the user's Freighter wallet and stores its hash for 10 minutes.
- `PATCH ...` with `operation: "approve"` or `"refund"` uses the signed Freighter transaction when the task has a user `ownerAddress`; otherwise it signs as the operator. `claim` is allowed after the deadline.
- `GET /api/escrow/status` reports the operator's token balance, a low-balance warning, and whether owner-funded escrow is enabled.
- `GET /api/escrow/tasks` lists public escrow index entries for `/escrow`. `GET /api/history/worker/:address` and `GET /api/history/team/:teamId` return public delivery history from released receipts.
- `GET /api/proof/:teamId/:taskId` powers the public receipt page and checks `get_task` on Stellar testnet.
- The task board reads the reward status from the team record and links to stellar.expert testnet.

## Deployed testnet contracts

### Existing tasks and receipts

- Escrow contract: `CBN3M5LL3KOMMT7KQQW5MYJYET5YIKPAFSUV5KEVKEQJ2GX3FLW3YG6X`
- Deploy tx: `3d8b79c8195ec983556ef344c3f2a7fb3804528cf1e8dd4d7ff7ad0e9f76b35d`
- WASM upload tx: `28270daeb9158b9369e7a119b5aaa6c9881e602b32ad461a5105c67d372af735`
- Operator address: `GDHFWUPWACXCOCVF4JKCEUKKWDSWRLFLCG4OTOWRF2R5PAMSCWZ32NLJ`
- Default token: `CAXJIGGVNQRUDNEBWL5PRYENFCGLXSDS4GSS7KU36K7R6RQGBJVCRYQF` (test USDC asset `USDC:GBREHRWVVFSDONHUV6RU6TLWJSUF5YJNI2CSMUO3EZWYONEO2HX4CMRW`)

Live testnet activity on this contract (17 December 2026):

| Task | Flow | Transactions |
| --- | --- | --- |
| 0 | `create_task_for_owner`, then Freighter-signed `cancel` | create `fcc5254ee52c7a722769ba5a450250508d00ef3a8df8b2edd0bbe9aefb03da7e` · refund `bebc0b2016637930a029ae3f43ee3fac8dd4ec9eb5d3a7b047458c50d55825e3` |
| 1 | `create_bounty`, `set_worker`, `submit_proof` (1 USDC, proof submitted) | create `63e30679f10685f2b0889f648bd2d8deeb36fd8f06a205ec713c3d124ca69780` · proof `163081526b93fd24407a6ef5acd11e2b3a11a31d5deda58682297b86414b5668` |
| 2 | `create_task`, proof, operator `approve` (1 USDC released) | create `7a6297ed8b92793150c4a123ef446278a471249ecf93930a61c914b757e71b2e` · proof `fb660aa61bee1235b49ee92b4863300215e917ef66800b52001720ab1c529add` · release `c4b27621bf9c0cf63fd73ebc8479b6089ba3944540b6594f232fc7d5328d140e` |
| 3 | `create_task` (2 USDC held in escrow) | `89f4aff0b6e226e9ea6df40032d51ec7a1e61a96e391a951ad0b31e773556d53` |

The live proof receipt for task 2 is at
<https://cairn.cairn-planner.workers.dev/proof/xavbh3zx5qfmwf86/xavbh3zx5qfmwf86-m1-t3>.
The old contract holds 4 USDC (task 1, task 3, and other existing test tasks). It predates the owner-funding methods, so it must stay available for old tasks and receipts.

### Owner-funded contract ready for the Worker switch

- Escrow contract: `CDB6PESU45KTWKSOF7M5MXH4OZUN4LKV3WCYMHS5TN4XOP22RT6DVLOB`
- WASM hash: `bd8ba1536d8db893757971ae1b78ee5f42b8370f9f2202ac8a044029e4b97591`
- WASM upload tx: `29346d4875805649ba08fc6a4f33a3d2ed3e0ed257bfe1a7c7ab5e1098030166`
- Deploy tx: `8bc5ef05524d5a7782c657b6f5f93dba514f06a0d9e94f0d746696a6e9c5d476`
- Operator: `GDHFWUPWACXCOCVF4JKCEUKKWDSWRLFLCG4OTOWRF2R5PAMSCWZ32NLJ`
- Default token: `CAXJIGGVNQRUDNEBWL5PRYENFCGLXSDS4GSS7KU36K7R6RQGBJVCRYQF`

This contract includes `create_task_from_owner` and `create_bounty_from_owner`. Its testnet flows passed: owner-funded assigned reward and approval (task 0), owner-funded open bounty with deadline claim (task 1), and owner refund (task 2). The Worker now reads and acts through each reward's stored `contractId`, so the old contract keeps serving old tasks. `wrangler.toml` still points to the old contract and keeps `STELLAR_OWNER_FUNDING_READY = "0"` until the safe rollout steps in [docs/owner-funded-escrow-rollout.md](../../docs/owner-funded-escrow-rollout.md) are run. Do not use discarded test deployment `CAYCFKD4YMHLNLBIUMJTBBBBTZ2SG44G4LOZ42BRDZG7YLG3L67KY2J6`.

## Key backup and recovery

The deployed escrow contract uses one operator account for funding, proof recording, and fallback approval/refund. This testnet deployment uses:

- Escrow contract: `CBN3M5LL3KOMMT7KQQW5MYJYET5YIKPAFSUV5KEVKEQJ2GX3FLW3YG6X`
- Operator address: `GDHFWUPWACXCOCVF4JKCEUKKWDSWRLFLCG4OTOWRF2R5PAMSCWZ32NLJ`

The operator key can call `create_task` variants, `create_bounty`, `set_worker`, `submit_proof`, and `claim`, and can approve or cancel tasks whose owner is the operator. The contract constructor fixes the operator address, so the operator cannot be changed on the deployed contract. If the key is lost, no new rewards can be created for this contract, operator-owned tasks cannot be approved or refunded, and open bounties cannot get a worker. User-owned tasks can still be approved or cancelled by their Stellar owner. Keep an encrypted backup off this machine.

### Back up

From the repo root, with the local identity in `cairn/.stellar/`:

```sh
scripts/backup-operator-key.sh ~/cairn-escrow-operator-backup.enc
```

The script asks for a strong passphrase (twice) and writes an AES-256 encrypted copy of `.stellar/identity/operator.toml` (the 24-word seed phrase). It does not print the seed phrase. Move the `.enc` file to a safe place that is not this laptop, such as a password manager attachment or an encrypted external drive. Keep the passphrase in a different safe place (for example a password manager entry), not next to the file.

Alternative: store the seed phrase or secret key in a password manager. Run `stellar keys secret operator --config-dir .stellar` in your own terminal and save it as a secure note with the operator address. Never paste it into chat, an issue, a commit, or a log.

### Recover on a new machine

1. Install the Stellar CLI and clone this repo.
2. Decrypt the backup into a fresh identity directory:

   ```sh
   mkdir -p cairn/.stellar/identity
   chmod 700 cairn/.stellar
   openssl enc -d -aes-256-cbc -pbkdf2 -iter 300000 \
     -in ~/cairn-escrow-operator-backup.enc \
     -out cairn/.stellar/identity/operator.toml
   chmod 600 cairn/.stellar/identity/operator.toml
   ```

   If you saved only the secret key instead, add it with the CLI:
   `stellar keys add operator --secret-key --config-dir cairn/.stellar` and paste the `S...` key when prompted.

3. Check the address. It must match the deployed operator:

   ```sh
   stellar keys address operator --config-dir cairn/.stellar
   # expect GDHFWUPWACXCOCVF4JKCEUKKWDSWRLFLCG4OTOWRF2R5PAMSCWZ32NLJ
   ```

4. Put the key back into the Cloudflare Worker secret, from the `cairn` folder:

   ```sh
   stellar keys secret operator --config-dir .stellar | npx wrangler secret put STELLAR_ESCROW_SECRET
   ```

   The contract ID is already in `wrangler.toml`, so the contract does not need to be redeployed. Confirm with `npx wrangler secret list`.

5. Keep the operator funded: it needs a little testnet XLM for fees, a trustline for the `USDC` asset, and testnet USDC to fund new rewards.

### Safety rules

- `.stellar/` is gitignored. Never force-add it or commit the seed phrase, secret key, or the decrypted backup.
- Do not reuse this testnet key on mainnet. For mainnet, generate a new operator and deploy a new contract.
- If the key leaks, anyone with it can release operator-owned escrow funds to recorded workers or refund operator-owned open tasks to the operator, and can record proofs and assign workers on open tasks. They cannot send escrow funds to a new address. Rotate by deploying a new escrow contract and updating `STELLAR_ESCROW_CONTRACT` and `STELLAR_ESCROW_SECRET`.

## Known limits

- Not audited. Testnet only for now.
- Operator fallback remains for funding, bounty assignment, proof recording, deadline claims, and approvals/refunds without Freighter.
- A worker Stellar account must hold a trustline for a classic asset such as test USDC before it can receive a reward. The Worker runs a simulated token transfer before funding and before a bounty claim, warns in the UI, and disables the action when the trustline is missing. Stellar still returns error `#13` if the wallet drops the trustline later.
- The default token is fixed at deploy time; each task can still store a different token contract.
- Task IDs are a counter from 0. The Worker stores the returned ID.
- Cancelled tasks stay in storage as `Refunded`. There is no delete function.
- Task storage has a ~30-day TTL unless touched by another action.
- The contract does not check the proof content. The owner decides what counts as proof.
- Open bounties are assignable once while funded and proof-free. `set_worker` cannot be changed after a proof is recorded.
