# Release checklist

## Automated gate

- [ ] `npm ci`
- [ ] `npm run check`
- [ ] `npm run test:e2e`
- [ ] `git diff --check`
- [ ] CI passes on the exact release commit

## Phone and wallet gate

- [ ] Open the production URL in a portrait phone and Nimiq Pay
- [ ] Connect a wallet on the landing screen without generating a plan
- [ ] Open a team invite with the added wallet and confirm no plan is required
- [ ] Confirm Routes separates Personal work and Teammate work without overflow
- [ ] Leave and reopen a remembered teammate route with the same signed wallet
- [ ] Generate a plan and confirm Today, Plan, Flow, Build, and Track render
- [ ] Open the sample and confirm Today, Plan, Flow, Build, and Track fit without horizontal overflow
- [ ] Confirm generation and refinement work without payment
- [ ] With two test wallets and a funded Stellar testnet operator, fund a small USDC reward on an assigned task, submit proof, approve, and confirm the USDC reaches the teammate's Stellar address (the worker Stellar wallet needs a trustline for the reward asset)
- [ ] Connect Freighter, fund a reward owned by the Freighter address, refund it with a Freighter signature, and confirm the task board shows **In escrow** then **Refunded**
- [ ] Fund an open bounty, claim it as an Editor with a Stellar address, submit proof, approve, and confirm **Released** with a claim deadline
- [ ] Confirm the claim-bounty sheet warns and disables the claim when the Editor's Stellar address has no USDC trustline, and confirm no claim request is sent
- [ ] Follow [the owner-funded escrow rollout](owner-funded-escrow-rollout.md): deploy the per-reward contract routing Worker first, wait for prepared actions to expire, then switch `STELLAR_ESCROW_CONTRACT` and set `STELLAR_OWNER_FUNDING_READY=1` together
- [ ] Confirm old proof receipts still verify after the contract switch, then connect an owner Freighter wallet with testnet USDC, fund an assigned reward and an open bounty from the owner wallet, and confirm refunds return to the owner
- [ ] Open `/proof/<teamId>/<taskId>` and confirm **Verified on Stellar testnet**, and check `/usage` counts escrowed rewards funded, proved, released, and USDC released
- [ ] Open `/escrow`, `/builder/<stellarAddress>`, and `/team-history/<teamId>` and confirm indexed entries and transaction links
- [ ] Ask the AI reward planner for suggestions, edit one, and fund it
- [ ] Confirm the wallet inbox shows review reminders and a claim-after-deadline reminder, and that **Claim after deadline** claims the reward
- [ ] Confirm the task board shows the escrow reward status and the approve action is blocked until proof is submitted
- [ ] Invite a second wallet and test Viewer and Editor access to Track
- [ ] Confirm the teammate cannot read the PRD, Flow, Build summary, or private notes

## Production gate

- [ ] `CREDIT_LEDGER_READY` is `1` only after the ledger reconciliation is complete
- [ ] Cloudflare has `GEMINI_API_KEY`; GitHub has Cloudflare deploy secrets
- [ ] The deployed commit matches the tagged commit
- [ ] `/`, `/privacy`, `/faq`, `/escrow`, a safe public share link, and the demo pack page links load over HTTPS
- [ ] `STELLAR_OWNER_FUNDING_READY` matches whether the deployed contract has the owner-funding methods
- [ ] CSP, HSTS, frame denial, and no-sniff headers are present
- [ ] README, changelog, app version, and public privacy copy match behavior
- [ ] `social-card.png` is a valid 1200 × 630 PNG and the social metadata describes the current execution loop

Do not mark a manual item complete without evidence. Never put seed phrases,
private keys, API keys, or confidential plan text in a release issue.
