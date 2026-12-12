# Klipd DAO implementation notes

**Local engineering build · 12 December 2026 · unaudited**

This is a testable Solidity implementation of the campaign and governance core in [the Base specification](Klipd_Protocol_Base.md). No official token address, verifier, or mainnet deployment is announced here. Never fund a Hardhat address. Local accounts are public and unlocked. The browser lab runs on a disposable chain with no public RPC server.

## Run a campaign

Use Node.js 22.22.1, npm and Python 3.10+ for the independent model. On ARM use Linux userspace with glibc and the native Hardhat EDR package. On this device the project runs inside the Linux environment under `/root/klipd-dao`.

```sh
npm ci --ignore-scripts
npm test
npm run demo
npm run lab
```

Open **http://127.0.0.1:4173** once the lab reports ready. Leave that terminal running. Stop with Ctrl+C. The lab contains a single shared local session. It accepts only loopback requests and a fixed sequence of test actions. It never asks for a wallet, seed or API key. Reset discards all simulated transactions.

1. Select a commission from 0% to 30%. The demo campaign explicitly permits up to 30%.
2. Fund a two-place fixed round and relay the signed entry. The agency and creator sign the same exact split. Four of five simulated operators authorize admission.
3. Choose an activity pattern, eligible views and interactions or simulate a missing report. Inspect the timeline and signed signals. Optionally request a correction, then finalize. The lab advances through day 43. See [the analytics modes](ORACLE.md).
4. Choose whether to burn test KLIPD. Withdraw each beneficiary’s credit. Check the vault balance against its ledger after each step.
5. Lock test tokens, delegate, propose a grant, vote and try execution after the timelock. The demo voter holds enough to decide the outcome. This is a concentration test, not a distribution recommendation.

With the default settings, the 212.30 mock USDC deposit pays 64 to the creator, 16 to the agency, 0.15 to the keeper, 128.95 back to the sponsor and 3.20 to the treasury after 16 local KLIPD are burned. Before the discount, the sponsor refund is 127.35. Each amount is represented in integer micro-USDC.

### Keep a node open for other clients

For integration work start `npm run node` in one terminal. In a second terminal run `npm run local`, then `npm run exercise`. These scripts require a local Hardhat node on 127.0.0.1 port 8545 with chain ID 31337. The node prints its public development keys. Keep it isolated from real wallets, sensitive browser sessions and network tunnels. Never import these keys into a funded wallet.

The local deployment writes addresses and bytecode hashes into ignored `deployments/local.json`. Exercise redeems a co-signed receipt, attributes USDC support to another clip, settles both rounds, burns the discount, withdraws balances and executes a grant. It advances the entire local chain clock. For a clean run restart the node and redeploy. The lab and the persistent node have independent state.

### Run a permissionless settlement pass

On the persistent local node, run `npm run sweep` after deployment whenever work is due. This command scans the local factory, court and proof order logs in 1,000-block pages. It checks live contract state before submitting transactions. It releases expired bookings, settles cases and proof orders, resolves deliveries, finishes entries, allocates pools, closes rounds, expires unused rebates and withdraws credits to the recorded beneficiaries. It never supplies observations, chooses winners, redeems sponsor discounts or advances time.

A reverted withdrawal appears in the failure table and sets a nonzero exit status. Other jobs continue. Run the same command again after the problem clears. Restarting reads the current onchain state, so another keeper can take over. A provider failure interrupts the pass. Avoid running a sweep during `npm run exercise` because that script expects to make the same calls itself.

The runner uses an unlocked simulated account and checks chain ID, Hardhat client identity, deployment bytecode hashes and contract relationships. It is for integration tests only. Each pass reads history again and scans entries in unclosed rounds. Public infrastructure needs a persistent index with reorg recovery, an independent signer, bounded gas budgets, redundant clients and alerts for missed work.

## Build and test

The compiler script runs pinned solc 0.8.39 through standard JSON with IR, optimizer runs 200 and Cancun opcodes. It checks both code size limits and outputs `build/contracts.json` and `build/standard-input.json`. Tests use the Hardhat EDR network and ethers with independently encoded EIP-712 wallet signatures. On a low-memory ARM64 device the default solc-js build can be slow. The optional environment variable `KLIPD_SOLC` accepts the path to the official Linux ARM64 native solc 0.8.39 after a SHA-256 check. No compiler download is needed when using installed solc-js.

```sh
npm run compile
node --test --test-concurrency=1 test/*.test.js
node scripts/demo.js
python3 Klipd_Accounting_Checks.py
npm audit
```

The single-test files can be run against a completed build with `node --test test/protocol.test.js` or `node --test test/plan.test.js`. Recompile after any contract change. The Python model independently checks integer formulas. It does not execute Solidity. Continuous integration uses the JavaScript compiler, a fresh install and a read-only repository token.

The Solidity tests include a blocked creator payment across three simultaneous rounds. They check an expired booking, a disputed delivery, missing evidence, a weighted pool, proof bounties and a restart by another keeper. A separate seeded scenario tracks balances across eight campaigns and varies matching rates, support, caps, tips and prior settlement. One vault reserves 100,000 places with a budget of 10 million mock USDC. Only a sample of places is occupied. This checks arithmetic at the configured limits. Throughput at full occupancy still needs load testing.

## Contract map

| Implementation | Responsibility |
|---|---|
| [Governance.sol](contracts/Governance.sol) | Fixed genesis issuance, supply checkpoints, burnable token, non-transferable vote receipts, timestamp snapshots, delayed voting, proposal queues, restricted parameter changes and a rate-limited treasury. |
| [RoundFactory.sol](contracts/RoundFactory.sol) | Validates terms, computes the deposit, scopes series, obtains service consents, atomically creates and funds a deterministic ERC-1167 clone. No administrative update path. |
| [RoundVault.sol](contracts/RoundVault.sol) | Bookings, signed routes, eligibility, social reports, pool weights, payment splits, one-time non-recourse bonus sales, discount burns and pull withdrawals. |
| [ReviewCourt.sol](contracts/ReviewCourt.sol) | Fixed signer and reviewer commitments, proof checks, onchain evidence commitments, direct panel votes, an appeal, default decisions and separately backed court credits. |
| [ProofOrders.sol](contracts/ProofOrders.sol) | Optional USDC bounty for the first signed report’s worker. A specific worker can be named. A missing qualifying first report returns the bounty at timeout. |
| [Protocol.sol](contracts/Protocol.sol) | Shared structs, exact token balance checks, signatures and internal credits. |
| [LocalOnly.sol](contracts/mocks/LocalOnly.sol) | Mock six-decimal USDC, test wallet and simulated proof checker. Constructors require local chain ID 31337. |

### Integrator notes

- Read `preview` immediately before approval. The sponsor calls the factory and accepts the exact terms hash and maximum deposit. Changes in governance settings invalidate stale previews. The gross schedule starts at 600 bps with up to 200 bps discount. Every round snapshots it. The burn quote is 10^13 token base units per micro-USDC.
- Use `Mode.Receipt` for co-signed edits and `Mode.Support` for matching actual deposits directly to the sponsor. Use `Mode.Signed` only with a known provider set. `Mode.Proof` accepts a sponsor-selected read-only adapter. Anyone can bind a dishonest adapter to their own round. A matching code hash alone does not make that round safe.
- The policy commitment must define the stable post and account namespace, evidence schema, disclosure predicates, timing and eligible units. External operators must check those facts. For receipt and support, the account key is the hash of the ABI-encoded creator address. An invitation leaf is the double hash of the ABI-encoded creator and account. A zero root enables open entry. A zero booking bond disables reservations.
- The [local client](scripts/chain.js) includes the current signing types. Domain names are Klipd Round and Klipd Review, version 1, scoped by chain and verifying contract. Change the local client's chain ID for any independent integration. Creator and agency signatures support EIP-1271. Nonces share a signer bitmap across actions. An advance buyer calls directly, supplies the price and acquires only the signed net bonus.
- All five operator keys and any 12 panel keys must consent to the exact commitment when used. Sort four distinct operator signatures by recovered address. Context comes from the entry or booking digest for admission and `reportContext` for measurement. The first timely valid report binds the bounty recipient. Legacy signed and proof modes only admit lower follow-up counts. Analytics modes use newer signed revisions in either direction. A sponsor cannot unilaterally switch policies.
- Time windows use inclusive starts and exclusive ends. For legacy signed and proof entries at time t, sample during days 30–31 and submit before day 33. A missing observation means zero bonus. With review enabled a positive result can be contested during days 33–36. Unresolved cases reach a deterministic decision no later than day 42. Calling `finish` too early reverts. Call `resolveDelivery` separately to realize delivery before measurement.
- Keepers discover work from events, inspect `entry`, `nextAction`, `window`, `creditOf` and the ledger, and send individual transactions. An unreported incentive or a deadline is never a transaction. Process every outstanding booking and entry, then seal and allocate every pool entry, including zeroes. Close once, exercise or expire the rebate and call `withdrawFor` on each creditor. Court and proof order settlement are separate from campaign closing.
- Each round uses one immutable implementation with both fixed and pool paths. The award mode is locked in storage at initialization. Fees go to the restricted DAO itself. Court balances are isolated from reward vaults but share one court contract across the factory. Published service offers are events. There is no central provider allowlist.

## Offline deployment planning

Prepare a local JSON file containing **public** inputs only. The fields are numeric `chainId` (84532 or 8453), public `deployer` address, integer starting `nonce`, and `allocations`, an array of objects with `recipient` and `tokens`. Use unique recipients and decimal strings for token amounts totaling 100,000,000. No production allocation is provided. Use independently verified vesting contracts as recipients where needed. The token has no post-genesis mint capability.

After compiling, run `node scripts/plan.js /path/to/public-inputs.json`. The result is an ignored unsigned plan containing four CREATE requests in order, predicted addresses, bytecode commitments and the compiler input hash. Nothing is signed or sent. The DAO creates the vote lock. The factory creates the court and implementation. Verify all generated addresses and child code, the chain, nonce, gas, asset proxy, decimals and recipients independently. Any intervening sender transaction invalidates subsequent predictions. Do not use predictions as deposit addresses. The planner pins [Circle’s native USDC addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses).

## Remaining release risks

- The read-only analytics clients have only been exercised with test responses. There is no production data pipeline, independent operator network or production proof circuit. The local mocks can assert synthetic facts. A real adapter requires provider permissions, authenticated ownership and timestamps, an audited parser and verifier, negative fixtures and a review of any mutable trust roots. There is no organic-view guarantee.
- This implementation uses a sampled metric and per-round rules. Some design alternatives remain outside the build, including a production indexer and keeper fleet, bulk proof aggregation, automated recurring budgets, full vesting and distribution, professional reviewer infrastructure, and a production wallet frontend. Operators must arrange their own service pricing and evidence delivery.
- Reviewer ballots are direct calls with an evidence root and reason. The court relies on the stated committees. Commitments alone cannot establish the quality or availability of private evidence. There is no public proof that signers are independent. A dishonest quorum can misallocate awards within a funded round.
- Independent contract audits, fuzzing across multiple actors and adversarial tokens, Base fork and Base Sepolia rehearsals against real USDC behavior, load and liveness benchmarks, key custody, monitoring, incident response and legal review remain open. The local test token cannot reproduce all issuer and rollup failures. A dependency audit cannot certify the Solidity code.
- The contracts have no privileged recovery path. Bugs in immutable shared code may affect every clone. Never put customer funds in this build. An audited version must have its own reproducible release manifest and deployment approval.
