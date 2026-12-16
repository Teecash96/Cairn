# Task Escrow

A Soroban contract for task rewards in USDC. It holds a reward and releases it only after a proof hash is recorded and the owner approves it.

Built for Cairn, for the Stellar Hacks: Full Orbit hackathon.

## What it does

1. The operator funds a task with USDC. The reward moves from the operator into the contract.
2. The operator records a SHA-256 hash of the worker's proof. The proof stays off-chain.
3. The operator approves the proof. The contract sends the reward to the task's worker address.
4. The operator can cancel a task and get a refund only before any proof is recorded.

The contract takes no fee and holds no private keys.

## Trust model: one operator

Cairn users sign in with Nimiq wallets, not Stellar wallets. They cannot sign a Stellar transaction yet. So the Cairn Worker runs one Stellar service account, the **operator**. The Worker checks the signed wallet session and the team role first, then calls the contract as the operator.

The operator can move funds only out of a task:
- to that task's worker, on `approve`; or
- back to the operator, on `cancel`, before any proof is recorded.

The operator cannot send escrow funds to any other address. A future version can replace the operator with per-user Stellar wallet signatures.

## Contract interface

| Function | What it does |
| --- | --- |
| `__constructor(token, operator)` | Sets the reward token (USDC Stellar Asset Contract) and the operator. |
| `create_task(worker, amount) -> u64` | Moves `amount` from the operator to the contract and stores a funded task for `worker`. Returns the task ID. |
| `submit_proof(task_id, proof_hash)` | Stores the 32-byte proof hash. Status becomes `ProofSubmitted`. |
| `approve(task_id)` | Needs a recorded proof. Sends the reward to the worker. Status becomes `Released`. |
| `cancel(task_id)` | Needs a funded task with no proof. Refunds the operator. Status becomes `Refunded`. |
| `get_task(task_id) -> Task` | Returns owner, worker, amount, proof hash, and status. |
| `token() -> Address` | Returns the reward token address. |
| `operator() -> Address` | Returns the operator address. |

Task status values: `Funded` (0), `ProofSubmitted` (1), `Released` (2), `Refunded` (3).

Errors: `InvalidAmount` (1), `TaskNotFound` (2), `NotTaskOwner` (3, unused), `NotTaskWorker` (4, unused), `InvalidStatus` (5), `Overflow` (6).

Amounts use the token's smallest unit. USDC has 7 decimals, so 25 USDC is `250000000`.

## Security rules

- Every state-changing call needs the operator's signature.
- A task can be released once, refunded once, and take one proof.
- Status changes are saved before the token transfer.
- Task entries are kept alive for about 30 days after the last action.

## Build and test

You need Rust 1.84 or later and the `wasm32v1-none` target.

```sh
rustup target add wasm32v1-none
cargo test
cargo build --target wasm32v1-none --release
```

The WASM file is at `target/wasm32v1-none/release/task_escrow.wasm`.

## Deploy to testnet

These steps use the [Stellar CLI](https://developers.stellar.org/docs/tools/cli/stellar-cli).

```sh
# 1. Create and fund the operator identity. Its secret key goes into the Worker
#    as STELLAR_ESCROW_SECRET. Its public key is the operator address.
stellar keys generate cairn-operator --network testnet --fund

# 2. Get the USDC testnet token contract address.
#    Testnet USDC issuer: GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5
stellar contract id asset --network testnet \
  --asset USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5

# 3. Deploy the escrow with the token address and the operator address.
stellar contract deploy --network testnet --source cairn-operator \
  --wasm target/wasm32v1-none/release/task_escrow.wasm \
  -- --token <USDC_CONTRACT_ID> --operator <OPERATOR_PUBLIC_KEY>

# 4. Give the operator testnet USDC so it can fund rewards.
```

Then set these Worker values:
- `STELLAR_RPC_URL` = `https://soroban-testnet.stellar.org`
- `STELLAR_ESCROW_CONTRACT` = the deployed escrow contract ID
- `STELLAR_ESCROW_SECRET` = the operator secret key (encrypted secret: `wrangler secret put STELLAR_ESCROW_SECRET`)
- `STELLAR_NETWORK_PASSPHRASE` = optional; defaults to the testnet passphrase

## How Cairn uses it

- `POST /api/team/:teamId/rewards` calls `create_task` when the owner funds a reward. The Worker records the returned task ID and transaction hash on the task with status `funded`.
- `PATCH /api/team/:teamId/tasks/:taskId` with `operation: "submit"` calls `submit_proof` with the SHA-256 hash of the completion note. Status becomes `proof_submitted`.
- `PATCH /api/team/:teamId/tasks/:taskId` with `operation: "approve"` calls `approve`. Status becomes `released`.
- The task board reads the reward status from the team record.

## Key backup and recovery

The deployed escrow contract uses one operator account. This testnet deployment
uses:

- Escrow contract: `CBOOCCWHW5AEGZ3TCENQGN4FB5GWU5YSI32BHFRSPC5ZC52YJIOAZMAI`
- Operator address: `GDHFWUPWACXCOCVF4JKCEUKKWDSWRLFLCG4OTOWRF2R5PAMSCWZ32NLJ`

The operator key is the only key that can call `create_task`, `submit_proof`,
`approve`, or `cancel`. The contract constructor fixes the operator address, so
the operator cannot be changed on the deployed contract. If the key is lost,
USDC in open tasks cannot be released or refunded, and no new rewards can be
created for this contract. Keep an encrypted backup off this machine.

### Back up

From the repo root, with the local identity in `cairn/.stellar/`:

```sh
scripts/backup-operator-key.sh ~/cairn-escrow-operator-backup.enc
```

The script asks for a strong passphrase (twice) and writes an AES-256 encrypted
copy of `.stellar/identity/operator.toml` (the 24-word seed phrase). It does not
print the seed phrase. Move the `.enc` file to a safe place that is not this
laptop, such as a password manager attachment or an encrypted external drive.
Keep the passphrase in a different safe place (for example a password manager
entry), not next to the file.

Alternative: store the seed phrase or secret key in a password manager. Run
`stellar keys secret operator --config-dir .stellar` in your own terminal and
save it as a secure note with the operator address. Never paste it into chat,
an issue, a commit, or a log.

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
   `stellar keys add operator --secret-key --config-dir cairn/.stellar` and
   paste the `S...` key when prompted.

3. Check the address. It must match the deployed operator:

   ```sh
   stellar keys address operator --config-dir cairn/.stellar
   # expect GDHFWUPWACXCOCVF4JKCEUKKWDSWRLFLCG4OTOWRF2R5PAMSCWZ32NLJ
   ```

4. Put the key back into the Cloudflare Worker secret, from the `cairn` folder:

   ```sh
   stellar keys secret operator --config-dir .stellar | npx wrangler secret put STELLAR_ESCROW_SECRET
   ```

   The contract ID is already in `wrangler.toml`, so the contract does not need
to be redeployed. Confirm with `npx wrangler secret list`.

5. Keep the operator funded: it needs a little testnet XLM for fees, a trustline
   for the `USDC` asset, and testnet USDC to fund new rewards.

### Safety rules

- `.stellar/` is gitignored. Never force-add it or commit the seed phrase,
  secret key, or the decrypted backup.
- Do not reuse this testnet key on mainnet. For mainnet, generate a new operator
  and deploy a new contract.
- If the key leaks, anyone with it can release escrowed funds to recorded worker
  addresses or refund open tasks to the operator, but cannot send funds to a new
  address. Because the operator is fixed at deploy time, rotate by deploying a
  new escrow contract and updating `STELLAR_ESCROW_CONTRACT` and
  `STELLAR_ESCROW_SECRET`.

## Known limits

- Not audited. Testnet only for now.
- One operator key holds the funding and calls all contract functions. If the key leaks, the attacker can release funds to recorded workers or refund open tasks, but cannot send funds to a new address.
- One token per deployment. Deploy again to use another stablecoin.
- Task IDs are a counter from 0. The Worker stores the returned ID.
- Cancelled tasks stay in storage as `Refunded`. There is no delete function.
- The contract does not check the proof content. The owner decides what counts as proof.
