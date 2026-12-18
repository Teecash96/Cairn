# Owner-funded escrow rollout

This plan turns on owner-funded rewards without breaking existing tasks or proof receipts.

## Why a new contract

The escrow contract has no upgrade method. Its constructor fixes the operator and default token, and its task IDs start at 0. A new deployment therefore gets a new contract ID and its own task IDs.

The old contract must stay in service. It still holds existing tasks and their USDC. Its existing `approve`, `cancel`, `claim`, and `get_task` calls must keep working.

## Compatibility rule

Each reward record stores its own `contractId`. The Worker now uses that stored ID for every read and action on an existing reward:

- proof receipt verification and task status reads;
- operator approve, cancel, claim, proof submission, and bounty worker assignment;
- Freighter-prepared approve, cancel, and owner-funded creation.

Only new reward funding uses the active `STELLAR_ESCROW_CONTRACT` from the Worker environment.

Freighter-prepared actions now store and check `contractId`. If the active contract changes between prepare and submit, the Worker rejects the stale action with HTTP 409. Prepared records expire after 10 minutes.

The new contract reuses the existing testnet operator and test USDC token. The operator is therefore authorized on both contracts. Old tasks keep the old `contractId`; new tasks store the new `contractId`. The public receipt, escrow explorer, builder history, and team history already read contract IDs from the reward record.

No KV migration is needed. Before switching, confirm that the live reward records have `contractId`; the current public receipt API already returns the old contract ID in its response.

## Testnet contract ready for rollout

- New contract: `CDB6PESU45KTWKSOF7M5MXH4OZUN4LKV3WCYMHS5TN4XOP22RT6DVLOB`
- WASM hash: `bd8ba1536d8db893757971ae1b78ee5f42b8370f9f2202ac8a044029e4b97591`
- WASM upload tx: `29346d4875805649ba08fc6a4f33a3d2ed3e0ed257bfe1a7c7ab5e1098030166`
- Deploy tx: `8bc5ef05524d5a7782c657b6f5f93dba514f06a0d9e94f0d746696a6e9c5d476`
- Operator: `GDHFWUPWACXCOCVF4JKCEUKKWDSWRLFLCG4OTOWRF2R5PAMSCWZ32NLJ`
- Default token: `CAXJIGGVNQRUDNEBWL5PRYENFCGLXSDS4GSS7KU36K7R6RQGBJVCRYQF` (test USDC asset `USDC:GBREHRWVVFSDONHUV6RU6TLWJSUF5YJNI2CSMUO3EZWYONEO2HX4CMRW`)

The contract interface exposes `create_task_from_owner` and `create_bounty_from_owner`. The operator and token values match the old contract.

The Worker environment still points to the old contract and keeps `STELLAR_OWNER_FUNDING_READY = "0"` until the rollout steps below are run.

## Release order

Do these steps in order. Do not switch the contract ID before the Worker code that honors each reward's stored contract ID is live.

### 1. Prepare

- Run `npm run check`, contract `cargo test`, and the WASM release build.
- Fetch the new contract's WASM and compare its SHA-256 hash with the local release build (`bd8ba1536d8db893757971ae1b78ee5f42b8370f9f2202ac8a044029e4b97591`). See [check a deployed contract](../contracts/task-escrow/README.md#check-a-deployed-contract-against-the-source).
- Back up the operator key with `scripts/backup-operator-key.sh` and keep the backup off this machine.
- Check the operator has testnet XLM for fees, a trustline for the test USDC asset, and enough test USDC.
- Confirm a current public proof receipt returns `"verified": true` and its old `contractId`.

### 2. Deploy the compatibility Worker first

Deploy the Worker while `wrangler.toml` still has:

- `STELLAR_ESCROW_CONTRACT` = old contract `CBN3M5LL3KOMMT7KQQW5MYJYET5YIKPAFSUV5KEVKEQJ2GX3FLW3YG6X`
- `STELLAR_OWNER_FUNDING_READY` = `"0"`

Command from the repo root:

```sh
npm run worker:deploy
```

Check that the old proof receipt is still verified and that the old contract still reads its tasks. Keep owner funding off during this step.

Wait at least 10 minutes after this deploy. This lets old in-flight Freighter prepared actions expire.

### 3. Switch contract and enable owner funding together

Edit `wrangler.toml` in one change:

```toml
STELLAR_ESCROW_CONTRACT = "CDB6PESU45KTWKSOF7M5MXH4OZUN4LKV3WCYMHS5TN4XOP22RT6DVLOB"
STELLAR_OWNER_FUNDING_READY = "1"
```

Deploy:

```sh
npm run worker:deploy
```

Do not set only the contract ID with owner funding off for a long period. Do not set the flag on the old contract.

### 4. Verify after the switch

- Open the old proof receipt at `/proof/xavbh3zx5qfmwf86/xavbh3zx5qfmwf86-m1-t3`. It must show **Verified on Stellar testnet**, with on-chain status `Released`.
- Check `/api/escrow/status` with a signed-in wallet. It must report the new contract ID and `ownerFunding: true`.
- Check an old `/escrow`, builder history, and team history entry still shows the old contract and old transaction links.
- Create a small operator-funded task on the old contract before the switch if a non-destructive action test is wanted, then refund it after the switch. Do not use a live demo task for this test.
- Connect Freighter with testnet USDC and fund one assigned reward and one open bounty from the owner wallet. Confirm both tasks store the new contract ID.
- Submit proof on the assigned reward, approve it from the owner wallet, and confirm the worker receives USDC.
- Refund an owner-funded task before proof and confirm the owner receives USDC back.
- Claim an owner-funded open bounty as an Editor and confirm the bounty records the worker address.
- Check `/api/proof/<teamId>/<taskId>` verifies a new reward against the new contract.

## Rollback

Keep the compatibility Worker code in place. To stop new owner-funded rewards, set `STELLAR_OWNER_FUNDING_READY = "0"` and deploy. New operator-funded rewards then use the configured contract, while old and new tasks still act on their stored contract IDs.

Do not roll the Worker back to code that always uses one environment contract after any new-contract reward has been created. Those rewards would try the wrong contract. If the contract ID must return to the old value, keep the per-reward routing code deployed.

## Testnet verification (17 December 2026)

A temporary Node script used the Worker's real `worker/escrow.ts` functions against Stellar testnet. The owner was a temporary funded Stellar account, not the Freighter extension. The script used a fresh contract; no production Worker or production KV data changed.

| Flow | New task ID | Transactions |
| --- | --- | --- |
| Assigned owner-funded 1 USDC, operator proof, owner approve | 0 | fund `46cbd276ff73b48f14197dc344e220cdaf72fc9e70e23c96c994941ec3d204c0` · proof `19c404c656b3c570de6ac1b8ef809546fa8f341073ef0e826db990baa87ae2fe` · approve `f4b02dcd2096f3f17789298f53b2611c5c1b15af4f280067ce7ce92e7b6819d9` |
| Owner-funded 1 USDC open bounty, operator assigns worker and proof, deadline claim | 1 | fund `1b4100830b800976722f8057c6edcf2202ad1d3eeac14cc0b496e16a0da52bcd` · assign `880026071f44130a40e1067d5729debd869cd93e5070195a01f6f8da468c7cf8` · proof `a48152426defd66ac1ef74a23025fea1ba64ec02538ca331759dc0dbb83ea972` · claim `2174e689633e32b81aa34b1ea85fea18f95b603ea6ca81d3c120cde3ca0b2432` |
| Owner-funded 1 USDC task, owner cancels and gets a refund | 2 | fund `8b926d66fae002fc8828e13078075fcf09c454075f1420bc3b314bbdbd25d8ba` · cancel `7849b19005d49c01fab46e83c26e86006b7ad4cdaf57b7516269ce33a17f90bb` |

Results:

- Temporary owner balance moved from 5 USDC to 3 USDC. The temporary owner paid 3 USDC into escrow, received 1 USDC back by refund, and paid 2 USDC to the worker.
- Worker balance moved from 45 USDC to 47 USDC.
- The new contract finished with 0 USDC held. Tasks 0 and 1 are `Released`; task 2 is `Refunded`.
- While `STELLAR_ESCROW_CONTRACT` pointed to the new contract, old task 2 still read as `Released` and old task 3 still read as `Funded` from the old contract.
- Old task 2 was absent from the new contract, which confirms the two task counters are separate.
- The live old proof receipt still returned `"verified": true`.
- Old contract task 3 still holds 2 USDC; the old contract's token balance was 4 USDC at the check.

Discarded test deployment: `CAYCFKD4YMHLNLBIUMJTBBBBTZ2SG44G4LOZ42BRDZG7YLG3L67KY2J6` is not for use. An early test stopped after creating task 0 there, and its temporary owner key was deleted, so 1 test USDC is locked in that task. Use only `CDB6PESU45KTWKSOF7M5MXH4OZUN4LKV3WCYMHS5TN4XOP22RT6DVLOB` for the rollout.

Not covered by this test: the real Freighter browser extension, the deployed Worker UI, and the production Worker switch.
