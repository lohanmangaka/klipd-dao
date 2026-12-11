# Klipd DAO technical specification
## A permissionless market for funded clips and measurable results

**Protocol design for implementation review · 11 December 2026 · EVM / Base mainnet · native USDC**

This specification accompanies the [Klipd DAO white paper](WHITEPAPER.md) by Lohan Mangaka. The contract names are proposed interfaces. There are no deployed Klipd contracts, audited verifiers or measured throughput claims in this document. Dollar examples assume one USDC trades at one dollar.

**A creator should be able to see exactly how much is funded, what they must prove, who can object, and when they can collect, before publishing.** A sponsor should be able to calculate its maximum spend and recover every unearned unit without asking Klipd.

A sponsor opens a funded round for 100 clips. A creator reserves a slot, posts a qualifying edit, earns 20 USDC for delivery and can earn up to 80 more for performance. The first 20 becomes irrevocable after review. A verified 60,000 qualifying views at 1 USDC per thousand earns another 60. If the final count is 9,000, the bonus is 9. The creator never gets a bill for money they already earned.

**The central design decision is to separate custody from measurement.** Even if a social platform, proof provider, review panel, DAO or Klipd itself fails, the vault has finite rules for every pending item. A dishonest source can still cause a wrong award inside those rules. Its authority and maximum exposure must be visible before funding.

### Reading guide

- [The product and its boundaries](#1-the-product) · [Contracts](#2-contracts-and-authority) · [Launching a campaign](#3-launching-a-campaign)
- [Settlement](#4-settlement) · [Evidence](#5-evidence-and-attribution) · [Disputes](#6-disputes) · [Agencies](#7-agencies-and-advances)
- [Solvency](#8-vault-accounting) · [KLIPD](#9-klipd-and-fees) · [DAO](#10-governance)
- [Implementation](#11-implementation-contract) · [Capacity](#12-capacity-and-operations) · [Failures](#13-failure-analysis) · [Acceptance tests](#14-deployment-criteria)

## 1. The product

| Decision | Specification | Why it matters |
|---|---|---|
| Settlement | Base, one canonical market, native USDC only | A creator needs one balance and one withdrawal path. No bridge secures a campaign. |
| Custody | Independent, immutable vault per funded round | A fee router, treasury or other sponsor cannot borrow the float. A shared implementation bug remains a systemic risk. |
| Work | Capped delivery plus performance, or a fixed prize pool | A sponsor chooses guaranteed capacity per accepted slot or wider participation at a variable rate. |
| Access | Open by default. Optional invitations or applications are explicit round terms. | Anyone can publish, index, submit to open rounds, relay, settle and claim without an app account. |
| Truth | Choose a named evidence policy with a declared trust model | An onchain sale, an authenticated platform counter and a person's judgment are different facts. |
| Finality | Pay for delivery once. Measure the bonus once. Keep deadlines finite. | No clawback from a wallet, blanket insurance promise or ongoing admin approval. |
| Revenue | Proposed 6% gross fee on rewards earned. Up to 2 percentage points recoverable by burning KLIPD. | The protocol retains at least 4% before rounding at these settings. Revenue and deposits are separate. |
| Power | No DAO access to vault principal. No token vote decides individual clips. | Even a successful governance takeover has limited authority. |

The economic settings, times, thresholds, gas assumptions and token quantities below are **proposed defaults for testing**. Hard requirements are identified by the checks that the contracts enforce.

### Why Base

Use chain ID **8453**, ETH for gas and Circle's native USDC at `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`, with six decimals. Recheck the address, proxy implementation, decimals and code against the deployment manifest on a fork before sending money. Reject bridged lookalikes. Base Sepolia is a separate signing domain with separate assets. See [Base chain IDs](https://docs.base.org/base-chain/api-reference/ethereum-json-rpc-api/eth_chainId) and [Circle's address registry](https://developers.circle.com/stablecoins/usdc-contract-addresses).

Base fits a business where disputes take days and high-value accounting can wait for Ethereum batch finality. Polygon PoS is viable and offers quick local finality through validator milestones. I prefer Base's Ethereum data publication and batch finality for this escrow, and one chain to avoid split liquidity, duplicated post registrations and cross-chain voting. This choice accepts Base sequencing, upgrade and data fee risks. It makes no claim that Base is always cheaper. Compare [Base finality](https://docs.base.org/specifications/transactions/transaction-finality), [Base fees](https://docs.base.org/specifications/transactions/network-fees) and [Polygon finality](https://docs.polygon.technology/pos/concepts/finality/finality).

USDC is an issuer-controlled settlement asset. [Circle's terms](https://www.circle.com/legal/usdc-terms) describe blocking and suspension powers. A frozen vault can retain correct balances while transfers fail. No escape function can guarantee spendability in that situation.

### What happens without Klipd

A second client can discover rounds from factory logs, reconstruct terms, check available slots, submit signed work, send the required evidence, open a dispute, call timeouts and withdraw. Only the round contract assigns money. A relayer may pay gas. Anyone can replace it. Contracts need a transaction to advance. The word *automatic* here means that an eligible call has a deterministic outcome and needs no administrator.

**Onchain** are the funds, deadlines, terms and evidence commitments, post nullifiers, signatures or proof checks, caps, objections, verdicts, weights, balances, fee discounts and governance. **Outside the chain** are the videos, platform databases, API authorizations, private evidence, creative judgment, proof generation, indexing and bank or mobile-money transfers. Never promise that Ethereum can identify a human viewer through a screen.

## 2. Contracts and authority

```text
Sponsor ── native USDC ──► RoundFactory ── creates and funds ──► RoundVault
                                                                 │
Creator + consent ─► admission ─► local uniqueness and capacity ──┤
Evidence ───────────────────────► pinned read-only verification ─┤
Any caller ── deadlines / valid verdicts ────────────────────────┤
                                                                 │
                  ┌──────────────────────────────────────────────┘
                  ▼
           internal USDC credits ── pull ──► creator / agency / advance buyer
                  │                          sponsor / reviewer / keeper
                  └─ earned fees only ─────► FeeSink ─► restricted DAO treasury
                       ▲
        sponsor burns KLIPD for a bounded rebate in that same vault

KLIPD holders ─► locked votes ─► Governor ─► timelock ─► future defaults and grants
```

| Unit | Authority | Forbidden capability |
|---|---|---|
| `RoundFactory` | Validate parameters, clone a fixed template, fund atomically, emit a canonical event | Moving funds after creation, changing a template under existing clones |
| `RoundVault` | Hold one round's USDC, enforce deadlines, compute awards, record credits and pull payments | Arbitrary execution, upgrade keys, asset approvals, yield strategies, external payout callbacks |
| `EvidenceAdapter` | Bounded `staticcall` to verify typed facts against a pinned policy | Writing state in the vault or supplying a payout address or amount |
| `CaseRules` | Internal library to check deadlines, votes or signatures and bond arithmetic | Moving USDC directly or prolonging its own deadline |
| `Directory` | Public provider offers, performance history, terms mirrors and optional trust labels | Granting permission to create or deciding a pending case |
| `FeeSink` | Receive realized non-rebatable fees through an exact transfer | Allowance over vault assets, callbacks into settlement |
| `KLIPD`, `VoteLock`, `Governor`, `Treasury` | Burn, delegated votes, delayed bounded grant payments, future configuration | Changing a live judge, reassigning a wallet, taking deposits, minting against fees |

Use separate fixed templates for fixed awards and pools. Deploy immutable logic and [ERC-1167 clones](https://eips.ethereum.org/EIPS/eip-1167) with single-use initialization in the creation transaction. Lock the implementation initializer. Check target code before cloning. Bind deterministic salts to creator, chain, factory, configuration hash and a user nonce. An existing balance at the predicted address confers no rights. Check exact balance increase on funding. Revert the entire transaction on any mismatch.

Each release has a distinct factory or immutable template ID. No beacon, adjustable implementation, general-purpose hook or registry lookup in a live payment decision. Code hashes alone cannot pin mutable storage, proxy targets or external dependencies. A high-assurance adapter must have immutable dependencies, verifier keys and trust roots, or disclose the exact remaining authority. Logic and configuration must be reproducible from public bytecode and creation inputs. See [OpenZeppelin Clones](https://docs.openzeppelin.com/contracts/5.x/api/proxy).

## 3. Launching a campaign

A **campaign** is a public series of rounds controlled by one sponsor address, preferably a smart account with recovery. A **round** is the funded contract. A label is never proof of brand identity. Derive the series ID from the sponsor and its salt. Only that sponsor can associate a new round with the series. Anyone can run a campaign under their own identity.

### Terms signed before funding

| Group | Required values |
|---|---|
| Identity | Chain, factory, template, sponsor, series ID, round nonce, refund address fixed to sponsor, permanent terms hash |
| Work | Source material commitment, rights granted, allowed edits, territory, disclosure policy, exact deliverables, objective predicates, enumerated grounds for review |
| Timing | Opening and closing timestamps, slot expiry, proof windows, review and appeal deadlines, last possible resolution |
| Economics | Gross reward budget `B`, seat count `N`, cap `C`, delivery amount `D`, rate and threshold, unit definition, or pool weight limits. Fee, burn quote and work prices. |
| Admission | Open or invitation root, reservation mode, identity scope, per-account and agency limits, maximum agency percentage |
| Evidence | Source namespace, policy hash, adapter address and code hash, custody of raw data, cutoff semantics, disclosure bits, review policy, signer keys and job prices |

Use canonical bytes for the human brief, such as [RFC 8785 JSON](https://www.rfc-editor.org/rfc/rfc8785/), and `keccak256(abi.encode(...))` for enforceable typed terms. Define amounts and external IDs as decimal strings in JSON. Put machine rules and finite reason codes onchain. Include content-addressed mirrors and a concise public description in creation data. Mirror only material that may be redistributed. Clients must display the hash of what they fetched and refuse to sign mismatches. A disappearing brief cannot introduce new obligations. Unprovable subjective allegations fail.

**Capacity.** Require `B = N × C` for a uniform fixed round. Split different maximum payouts, platform policies or risk budgets into sibling rounds in the same campaign. This makes the maximum allocation visible. For a pool, set `B` and the maximum entrant count independently. In both, bound the round's time and total service spend. Do not let a sponsor quietly reduce an advertised pool or change a commission.

**Top-ups and recurring work.** A top-up opens another funded round with its own slots. An onchain revenue source may become the sponsor through a dedicated budget wallet with a per-period spend limit, fixed template hash and no external swap privileges in the vault. Anyone can trigger a fully funded rollover. Insufficient funds create no promise. Retainers use funded delivery slots per cycle. Milestones use separate amounts and deadlines. A private campaign restricts admission, while its transactions remain public.

### Two ways to obtain capacity

1. **Publish then register.** An open entrant submits proof of a new eligible post and a signed payout split in one transaction. A successful transaction consumes one seat and fixes the entitlement cap. If the last seat was taken, the transaction reverts. This is a real risk for anyone creating before registration. The interface must show it.
2. **Reserve then publish.** Bind a slot to an eligible creator and their signed terms before work. Require account-control evidence or an invitation. In open rounds take a published USDC booking bond, for example 2 USDC, which an agency may supply. Limit one outstanding reservation per account. Within 24 hours and before close, prove a post created after reservation. Conversion returns the bond as a credit to its payer. On expiry, anyone can release the seat. Credit half the bond, rounded down, to the caller and the rest to the sponsor. Require `bookedAt + 24 hours ≤ admissionClose`. Use strictly increasing seat IDs, bind the bond payer and consume the creator’s booking consent once. A sponsor can still grief through fake entrants. Use sponsor invitations where guaranteed production slots matter.

Slots never oversubscribe. Count pending bookings plus registered entries against `N`. Recycle only expired unconverted bookings, using a new reservation ID. A registered entry permanently consumes one admission, even if it fails, bounding work costs. Expired yet uncleared bookings have a permissionless single-item cleanup path. Increment the active count at booking. Decrement it exactly once on conversion or expiry. Both paths terminate the booking record. Expiry also releases the account, agency and fixed reward reservation. All outstanding bookings must clear before accounting closes. Lifetime booking IDs cannot be enumerated by a closing transaction.

**Open access is vulnerable to Sybils.** A per-account cap is useful only inside its declared identity namespace. Consider many small staggered rounds, short booking periods and invitation rounds for costly commissions. Report concentration by account and agency. Splitting a wallet or buying accounts can circumvent these limits. No first-come system is fair by construction.

## 4. Settlement

### Fixed awards

All USDC values are integers in millionths. Count time in UTC seconds using the chain timestamp. Intervals are half open, `[start,end)`. The timeout path becomes valid at `end`. Require a bounded round duration, for example at most 30 days for admissions. No automatic deadline extensions.

```text
                  booking ── expires ──► free seat
                     │
valid registration ──┴─► delivery pending ── invalid ─► zero and done
                               │
                            valid ─► irrevocable delivery credit
                               │
                               ├─ delivery only ──────► done
                               └─ measurement ──► bonus or zero ──► done
```

Let `t` be registration time. The reference social policy accepts a new post published at or after opening and at most 24 hours before `t`. It measures a **lifetime counter on a new post**. The counter may include those first 24 hours. A different cutoff requires a different policy. Reject future publication timestamps.

| Clock | Action | Contract outcome when a party disappears |
|---|---|---|
| At `t` | Verify eligibility, creator signature, post ID and capacity. Record terms and route. | No valid admission means no funded promise. |
| `[t,t+3d)` | Object to delivery on an allowed ground if review is enabled. | Silence accepts a valid entry. |
| By `t+9d` | Finish any delivery case. Anyone may book the result. | Case rules below produce a result even without reviewers. |
| `[t+30d,t+33d)` | Submit performance evidence for the pinned observation period. | No positive evidence means zero bonus. Delivery stays earned. |
| `[t+33d,t+36d)` | Challenge the frozen performance candidate if the policy allows. | No case means the verified result stands. |
| By `t+42d` | Resolve remaining cases and finalize the bonus or pool weight. | Anyone can finalize from stored facts, even years later. |
| After entry close and all terminal work | Reconcile fixed awards, or seal the pool then allocate its prizes. | No claim by the creator is needed to recognize a debt or issue the sponsor refund. |

A deadline determines the outcome, not the time a keeper calls. Make `resolveDelivery` callable inside `report`, `objectPerformance` and `finish`. A late delivery keeper cannot invalidate an otherwise timely report. Do not revert completed cleanup through a failing unrelated operation. Offer standalone cleanup. Store every timely report, objection and vote needed by timeout logic. No call to the platform, directory, proof adapter, reviewer, token or DAO occurs on a timeout. A caller still pays gas.

**Terminal dispatch.** Immediate accepted edits become terminal at registration. Onchain support has one measurement cutoff and no social proof window. For social rounds, if review is disabled, valid delivery resolves at registration and the reported result can finalize as soon as the report window ends. With review enabled, an invalid delivery finishes the entry immediately on resolution. A valid delivery with no bonus branch also finishes at that point. All other fixed entries finish when their measurement result is final. Pool entries follow the same rules with no delivery credit and always set a weight, including zero. A no-report path cannot open a review of a nonexistent positive award. Keep an explicit `seenReport` flag so the first authenticated positive sample is not compared to a default zero.

For a fixed award let `V` denote eligible units, `Q` the minimum units, and `R` the gross micro-USDC rate per thousand. Enforce `0 ≤ D ≤ C` and `C > 0`. The threshold applies to the bonus only. It never removes delivery pay.

```text
delivery  = validDelivery ? D : 0
eligible  = validDelivery AND validPerformance AND V >= Q
bonus     = eligible ? min(C - D, floor(V * R / 1000)) : 0
gross     = delivery + bonus
```

Paying a flat amount uses `D = C` and no measurement. A performance-only order sets `D = 0`. Reject configurations with a useless performance branch, such as a zero rate for a positive maximum bonus. For an explicitly priced threshold bonus, replace the rate expression with the fixed bonus in the signed terms. Use full-precision multiplication and division, reject unsafe casts and check inputs before storing. Never use floating point.

### Fixed prize pool

Use only for social reports with comparable units and the same observation policy. No delivery payment, advance or promised CPM. At registration disclose `B`, the maximum number of entrants and the formula. Each terminal entry contributes once:

```text
w[i] = passing both checks and meeting Q ? min(V[i], weightCap) : 0
W    = sum of terminal weights
```

Seal after admissions end, all bookings clear and every registered entry is terminal. Since each terminal transition adds its weight to storage once, sealing is constant work. For each entry anyone can then call `allocate(i)` once to credit `floor(B × w[i] / W)`. When `W = 0`, all awards are zero and the reward budget returns. Resolve zero-weight entries without division. Track remaining allocations including zeroes, or count only positive entries consistently. This specification counts **all** registered entries. No early withdrawals against an unfinished denominator.

Example with 1,000 USDC and weights 1, 2, 4 gives 142.857142, 285.714285 and 571.428571 USDC. The sponsor recovers 0.000002 USDC of dust. For a positive denominator the dust is less than one micro-USDC per positive entry. A single valid participant can win the entire pool. Cap the **pool itself** at the amount the sponsor can risk on one source failure. A weight cap cannot enforce a maximum dollar award.

A keeper can finalize a forgotten entry with a public entry ID. It cannot withhold a private distribution tree and trap the round. The cost of this property is one allocation per entrant, plus exposure to a slow last dispute. Use smaller independent pools to reduce that delay.

## 5. Evidence and attribution

### Choose the promise the sponsor is buying

| Policy | Admits and pays using | Main trust assumption |
|---|---|---|
| **Accepted edit** | Sponsor and creator co-sign a precise work receipt, including content hash and payment, redeemed against a funded slot. Delivery only. | The sponsor may decline to sign. Display this before work. After redemption the sponsor has no veto. |
| **Onchain support** | A registered content commitment receives actual USDC support for the sponsor through its round. Bonus only. | Measures money received, not authorship, impressions or causation. |
| **Verified platform report** | An immutable verifier checks an authenticated report and its extraction rules in the EVM. | Source, report semantics, cryptography, setup and any attestors the proof relies on. |
| **Signed platform report** | A disclosed threshold of independent operators signs the exact same normalized observation. | A sufficient signing coalition can lie. Its signatures are the evidence, not a cryptographic proof of the source. |

These are separate, opt-in markets. The factory must reject combining an unavailable verifier with an automatic downgrade to a weaker one. The interface should put the source, permissions, fee and worst-case loss on the transaction preview. A creator can use another application for the same evidence policy, subject to platform access.

**Onchain support example.** A sponsor creates a funded matching campaign for creators who bring financial supporters. Admit a creator-signed commitment to a specific edit under the brief. Require `D = 0`, fixed awards, no social adapter and a support share `s ≤ 2,000` basis points. From registration to `t+30d`, `support(entry, amount)` transfers the caller's own USDC directly to the sponsor with an exact balance-delta check, then increments the entry counter in the same transaction. Reject self-transfers to the payer, zero amounts, vault accounts as destinations and any refund or reversal promise. No arbitrary receipt imports. Emit the payer, entry and units. Require a positive share. Delivery is valid at registration with no delivery payment or case. The bonus is `min(C, floor(receipts × s / 10,000))`. Finalize at cutoff without a performance case.

If a sponsor receives 300 USDC at 20%, the clip earns 60. A creator spending their own 300 receives at most 60 back from this rule. Sponsor collusion can still fabricate volume, hence no emission or reputation privilege based on volume alone. This is attributed financial support, not proof of a purchase. Keep it separate from consumer orders with return rights.

**Accepted edit example.** A creator delivers a rights-cleared file to a client. The client signs a 75 USDC receipt bound to a specific creator, reserved seat, artifact, nonce and deadline. Anyone can redeem it before expiry. The delivery award is immediate with review off. Co-signing and redeeming atomically or using an existing reservation protects against a signed order losing a capacity race. An unredeemed signature alone does not reserve funds. Use this policy for subjective work only when the creator accepts pre-signature client risk.

### A post belongs to one payout route

1. Request an unpredictable, single-use challenge bound to chain, vault, creator, identifier namespace, action, nonce and expiry. Authenticate account control through a permitted account-owner session or a proved public nonce. Verify account identity and post ownership together. A username, URL, screenshot or bio string by itself is insufficient.
2. Verify a stable post ID, owner, publication time, required disclosure predicate and clip commitment. For private inputs, a circuit or policy-defined attestor can derive scoped pseudonyms. The identifier must be derived canonically from authenticated data. A user-chosen salt cannot let one post generate many IDs.
3. Compute `postKey = H(abi.encode(platform, canonicalPostNamespace, canonicalPostId))` or its verified equivalent. Mark used **within the round**. Bind the authenticated account key and the creator's signed recipient before state changes. Anyone may relay, nobody may change a split. Account recovery affects new entries only.
4. For series exclusivity, use an optional immutable series registry restricted to its factory's rounds from that series, with a fixed ID policy. Consume atomically on valid registration. Other sponsors cannot squat a global video ID. Across unrelated campaigns the same original may be licensed twice. Cross-platform re-edits and copyright are review questions. A perceptual hash can flag similarity but cannot decide ownership.

### The verifier contract

A social admission or report carries a typed statement. The vault computes expected context itself and matches every field. The adapter verifies facts only. `H` denotes Keccak-256 with typed, unambiguous encoding. Distinguish domains for accounts, posts, reports, votes and authorizations.

```text
Context = (chainId, vault, termsHash, policyHash, action, creator,
           seatOrEntryId, postKey, accountKey, windowId, nonce)
Facts   = (contextHash, sourceId, publishedAt, observedAt, periodEnd,
           ownershipOK, disclosureOK, publicStatus, metricId, units,
           evidenceCommitment, worker, expiry)
```

Define absent fields by a versioned schema and reject noncanonical encodings. For admission without a seat, use the creator's signed nonce as the precomputable registration reference. For later reports, use the assigned entry ID. Recheck owner and post linkage. Prove the correct host, certificate path, method, path, parameters, account scope, response status, relevant headers, exact structured fields and their relationship in the **same authorized session**. Reject ambiguous duplicate fields, truncation, overflow, stale cached responses, unrelated account data and invalid proofs. Bind time to an authenticated response and an independent freshness mechanism, such as a recent onchain challenge embedded in the attested session. A prover-supplied timestamp or a bare HTTP date cannot establish freshness.

Use a closed report with `periodEnd = t+30d` only if the provider really supports that cutoff. Otherwise explicitly sell a **sampled counter**. The sample must be observed in `[t+30d,t+31d)` and submitted before `t+33d`. This can include activity past day 30. For a sampled policy use the minimum valid submitted count in the observation interval. An authenticated definitive deletion or failed mandatory disclosure makes it zero. A transport failure, revoked token or ambiguous “unavailable” is not evidence of deletion. For closed reports use the same conservative minimum for inconsistent valid totals and emit a conflict event. No evidence by deadline means zero performance. Reports cannot reduce an already earned delivery award. The system cannot force a creator to reveal every private correction.

**Proof path.** Anyone can submit a valid proof. A commitment, encrypted file or URL alone has zero authority to move money. Pin circuit version, public input encoding, verifier and setup assumptions, accepted trust roots, source parser and report freshness. A TLS presentation can authenticate selected data under its reference trust model. It does not certify that a platform's users were human. [TLSNotary's explanation](https://tlsnotary.org/docs/faq/) distinguishes the roles of prover, verifier and notary. No universal or production-ready Klipd social circuit is assumed.

**Signature path.** As a reference policy require four distinct signatures from five precommitted operator keys over one identical `Facts` digest. Operators verify the same observation package, not five asynchronous live counts rounded to match. Use purpose-specific keys and sorted distinct signer addresses. Enforce the same deadline, bounds, ownership predicates and context as the proof path. Any operator can publish an offer and any sponsor can select a set. Admit only keys that consented to this job. This is permissionless market entry with trusted verification for that round. Four keys under one operator are one real-world trust source. Do not advertise stake or honest-majority guarantees that the contract cannot enforce.

### Paying for reports without an exclusive operator
A sponsor or creator can post a funded USDC job in a separate immutable `ProofOrder` contract. Pin the vault, entry, policy, window, authorized data access, bounty, proof deadline and funding party. In an open job the first accepted report binds a worker address inside its authenticated statement. In a private job the owner consents to the named operator.

The vault records the first accepted worker and digest even when a later valid correction reduces the payout. Anyone can show that stored record to the order contract for a single credit to the bound worker. A copied transaction cannot steal the bounty. If no qualifying record exists by deadline, anyone can return the deposit to its funder. Qualification uses the vault's recorded acceptance time, never a race between a late bounty claim and a refund. Require the order deadline to equal the report submission cutoff. A private job pays only if its authorized worker supplied that first report. State this condition before work.

A job pays for a valid observation, including zero. It cannot buy a favorable result or block a direct permissionless report. Capping one bounty per job prevents repeated billing. Keep this budget and its ledger completely outside the campaign.

### Privacy and availability
The public minimum is a scoped identifier, eligibility result, amount or weight needed for recomputation, timestamps and a commitment. A payout can itself reveal a count. Never put cookies, authentication tokens, direct messages, raw private analytics or identifying case files in calldata, events, or permanent public storage. Encrypt evidence to authorized reviewers, define permitted retention, provide redundant retrieval while allowed and delete when required. Hashes can still be linkable. Where public facts are impermissible, verify a compliant minimal output in a circuit or leave that policy disabled. Unavailable evidence cannot support a new adverse verdict. No permanent archive is a substitute for permission.

### Platform reality check

| Source | What can be specified now | What must be demonstrated before enabling it |
|---|---|---|
| TikTok | [Video Query](https://developers.tiktok.com/docs/en/tiktok-api-v2-video-query) checks an authorized user's videos and lists fields including views and creation time. [User Info](https://developers.tiktok.com/docs/en/tiktok-api-v2-get-user-info) distinguishes app and developer scopes. | Permission for commercial settlement, stable identity across the actual apps used, disclosure evidence, quotas, time semantics and a tested verifier. This endpoint alone cannot supply the original reach, feed, geography and watch-time model. |
| YouTube | [Analytics metrics](https://developers.google.com/youtube/analytics/metrics) define engaged views. Distinguish them from generic starts or views. | Review [developer policies](https://developers.google.com/youtube/terms/developer-policies), especially III.E, III.F and III.L. Restrictions cover incentives, scraping, storage and derived metrics. Document applicable approvals for the exact use. Do not offer payment to viewers for engagement. |
| Instagram | [Meta's insights guide](https://developers.facebook.com/documentation/instagram-platform/insights) describes professional accounts and media insights. | Test account type, scopes, eligible media, current metric definitions, lawful retention and commercial use. |
| Other networks | Accepted edits or attributed onchain support where permitted | No generic URL-to-CPM fallback. Require a separate policy and a reproducible integration test. |

**Fraud policy.** Prefer a clearly defined unit the platform actually reports. Where both total views and reach are available for the same period and permitted, a possible explicit rule is `V = min(views, floor(3 × reach / 2))`. Missing reach invalidates that policy. It never becomes unlimited reach. Do not multiply five uncalibrated engagement ratios into everyone's wages. Rate spikes, weak watch times and visual similarity can direct scrutiny. Publish versioned false-positive and appeal rates by language, audience size and platform before making any heuristic a payment condition. An adverse decision needs a stated ground and evidence.

**Rights.** Sponsors must define the license to edit source footage, disclosure requirements and reuse permissions. Require creator warranties and a way for rights holders to send evidence. Copyright disputes and ad disclosures can require human and legal review. A hashtag check cannot certify legal compliance. For US-facing campaigns see [FTC guidance for creators](https://www.ftc.gov/business-guidance/resources/disclosures-101-social-media-influencers). A frontend can hide harmful campaigns without a key that seizes legitimate claims.

## 6. Disputes

**Use the smallest possible court.** Deterministic checks run inside the contract. Invalid signatures, wrong post IDs, duplicate redemptions and impossible amounts revert. Timely corrected source data follows the stated aggregation rule. None of these needs a jury. An optional human review can decide only an enumerated question outside the verifier, such as whether the clip copies an unlicensed edit or there is documented prohibited paid traffic. Disable subjective review for objective-only rounds. Nobody can file a generic “bad quality” veto.

### A bounded case with a funded appeal

The round pins distinct initial and appeal panels, their consent signatures, evidence standard and prices. Candidates can advertise freely. Anyone may assemble a different panel for another round. Use separate sources of control for the evidence operators, reviewers and sponsors. Enforce address disjointness where known, publish affiliations and never claim that different addresses prove independence. A named panel is susceptible to bribery. It makes the trust requirement visible and avoids relying on a thin, token-weighted jury market.

Let `h` be the end of the relevant three-day objection window. Times are relative to `h`, even if the case opens on day one.

| Interval | Allowed operation |
|---|---|
| Before `h`, inside the objection window | Anyone opens a case with an allowed reason, evidence commitment, bond `b` and prepaid review fee `J1`. One case per entry per leg. Additional permitted evidence can join that case without resetting the clock. |
| `[h,h+1d)` | Evidence and response period. Creator and other challengers may add to the record. |
| `[h+1d,h+2d)` | Five primary keys vote. Four matching rejection votes on the same allowed ground reject that leg. Otherwise the original result stands. |
| `[h+2d,h+3d)` | Anyone can fund one appeal with `J2`. Record the initial decision and the requested reversal. |
| `[h+3d,h+4d)` | Appeal evidence and response. |
| `[h+4d,h+6d)` | Seven disjoint appeal keys vote. Five matching votes to reverse change the decision. Without that threshold the original panel's result holds. |
| At or after the applicable deadline | Anyone can book the stored result. No appeal means final at `h+3d`. No challenge means final at `h`. |

Cases exist only for social deliveries and positive performance candidates with review enabled. Delivery rejection sets both awards to zero. Bonus rejection affects only the pending bonus or weight. Juries cannot pick a new count or redirect money. For each round of voting, use one ballot per authorized key, signed over case, stage, evidence cutoff, verdict, allowed ground, reason commitment, expiry and domain. Record ballots onchain before cutoff. A rejection or reversal must include the specified reason code and an evidence reference from the admissible record. Absence of a qualifying ground cannot be coded as a rejection. Use an immutable evidence accumulator frozen at the cutoff, with fixed maximum sizes and separate slots for appellant, respondent and supplementary evidence. Make additional evidence commitments discoverable by event without forcing a loop over them. A first filer cannot withdraw the case, monopolize the grounds, prevent a response or undo another person's appeal. Open ballots are auditable and may enable herding or vote buying. Disclosure is required.

**Money rules.** Set `b`, `J1` and `J2` to fixed micro-USDC amounts in the template terms. Disclose their size against a typical award before signing. A panel with at least four primary or five appeal participants divides its prepaid fee equally among timely participants, independent of side. Return all integer dust to the fee payer. Below participation quorum, refund that panel's fee. Primary nonparticipation leaves the initial verified claim standing. Appeal nonparticipation leaves the primary result standing. Return `b` to the original challenger if the final ruling rejects the leg, otherwise compensate the creator with `b`. The appeal payer bears the appeal fee if the panel participates. No successful challenge earns a percentage of a sponsor's recovered principal. Credit everything internally, once. Panel loops are bounded by seven.

This prices denial of service but does not guarantee an independent watcher will pay to police small awards. Sponsors or monitor collectives should budget their own reviews. When a 4 USDC clip would need a 50 USDC hearing, use a strictly mechanical policy and disclose that residual fraud risk. A self-challenge still leaves the case open to others. Evidence suppression, panel collusion and false rulings remain possible. A neutral external arbitrator would require its own pinned policy, tested integration and finite default. The reference design has no bridge or external court callback.

## 7. Agencies and advances

An agency is a signed route for a particular entry. It may curate creators, train them, arrange production, pay gas or connect them with local payout providers. It cannot take custody of the parent budget. One agency can route work to many campaigns. The creator signs the exact vault, agency address, percentage, recipient, content reference and terms. The agency co-signs. No nested cuts or mutable downstream rules.

- Proposed sponsor default maximum **20%**, immutable factory ceiling **30%**. A direct entry pays zero agency fee. Reject inconsistent zero addresses or unsigned nonzero fees. Enforce sponsor limits on agency seats at registration, including reservations. In pools a seat limit is not a dollar limit.
- Apply the percentage to **cumulative** gross earned by that entry. On each leg the agency earns `floor(newGross × a / 10,000) − floor(oldGross × a / 10,000)`. The creator receives the remaining increment. This makes penny rounding independent of how many times the vault is called.
- Display a quote in gross USDC, commission, net creator amount, proof costs, and whether any future credit has been assigned. The protocol charges the sponsor separately. Mobile money, FX, taxes and local cash-out fees are separate service agreements.

### Early cash without early release of escrow

Only for a fixed, valid, delivery-final social entry with an outstanding bonus and before its measurement window opens. The creator may sign a single non-recourse sale of the **net future bonus** for a fixed upfront price. A buyer explicitly accepts the same terms. Bind entry, buyer, creator, price, maximum receivable, expiry and independent nonce. Require a positive price, buyer and creator to differ, no earlier assignment and no revocation before execution. Buyer funds the price in USDC in the same transaction that records the irrevocable beneficiary and credits the creator. No transferable bearer token, leverage, rollovers or secondary assignment. Check the buyer's authorization and exact incoming amount. Do not let an agency sign for the creator.

Example under a 20% commission, with 20 delivery and an 80 maximum bonus:

| Event | Creator | Agency commission | Advance buyer |
|---|---:|---:|---:|
| Delivery final | +16 | +4 | 0 |
| Buyer purchases future bonus for 30 | +30 | 0 | −30 |
| Final bonus 60 | 0 | +12 | +48 |
| Alternative final bonus 0 | 0 | 0 | 0 |

The buyer makes 18 in the first outcome and loses 30 in the second. The sponsor pays only for verified results. Even if the buyer is the agency, show both roles separately. A creator can stop providing evidence after selling the bonus. Buyers must price this or require an authorized reporting arrangement. No recourse to unrelated earnings. Use a template without assignment where commercial or financial rules make it inappropriate.

## 8. Vault accounting

Every operation must preserve two independent properties. **Solvency** means the contract has at least as much USDC as it owes. **Correct allocation** means each party gets the right share. A perfectly solvent vault can pay a fraudulent report. Test both.

### Funding and independent ledgers

```text
u          = 1 micro-USDC
bps        = 10,000
f          = 600 bps proposed gross fee
r          = 200 bps proposed maximum discount
F(x)       = floor(x × f / bps)
Rmax(x)    = floor(x × r / bps)
S          = N × (tipDelivery + tipMeasure + tipAllocate)
deposit    = B + F(B) + S
```

Zero unused tip types. A tip is a one-time credit to the caller who actually performs that terminal transition. A failed delivery pays only the delivery tip. Each admitted valid delivery requiring measurement earns its keeper the measurement tip on finalization, even if the result is zero. A pool allocation earns the allocation tip once per registered entrant. No tip for repeating a transition, submitting arbitrary claims or merely calling close. Permit an interested party to close directly. Price tips against observed gas and disclose that self-finalization earns them too. The total extractable amount is bounded by `S`. A sponsor can set tips to zero and rely on interested actors.

Proof generation, professional monitoring and gas sponsorship are priced services. A client can procure them competitively under a separately signed quote. They are **outside** this deposit and the 6% fee unless an explicit separate funding agreement covers them. Never promise a provider a percentage of uncertain future settlement for compulsory work. Show the creator any out-of-pocket cost before registration. A sponsor buying full coverage must fund that quote separately. For court fees the objector and appellant fund the case directly.

| Stored component | Increased by | Decreased by |
|---|---|---|
| `rewardRemaining` | Initial `B` | Gross credits booked, then residual sponsor refund |
| `feeHeld` | Initial `F(B)` | At close, split into refund, potential rebate and fee recipient credit |
| `serviceRemaining` | Initial `S` | Terminal tips and unused refund |
| `bondHeld` | Booking bonds, case bonds and review fee prepayments | Returns, compensation, earned panel fees, expiry split |
| `rebateHeld` | Maximum earned rebate at close | Burn-backed sponsor credit or expiry to fee recipient |
| `totalCredit` | Sum of all newly earned internal balances including advance cash | Successful USDC withdrawals |

```text
accounted = rewardRemaining + feeHeld + serviceRemaining
          + bondHeld + rebateHeld + totalCredit
require USDC.balanceOf(vault) >= accounted
totalCredit = sum of all unwithdrawn credits, maintained incrementally
```

Advance cash is added to `totalCredit` on receipt. Attributed support goes directly from payer to sponsor and never changes vault assets. Direct unsolicited transfers create excess only. Do not use raw balance to size awards, close a round, set voting weight or charge a fee. No generic rescue or sweep of USDC. This deliberately leaves mistaken unaccounted USDC transfers stranded. Make the funding UI unambiguous.

**Award booking.** Increment lifetime gross `E` by the newly earned amount `g`, decrement `rewardRemaining` by the same amount, then credit the split. `E` never decreases on withdrawal. Enforce `E ≤ B`. In fixed rounds additionally maintain `reserved`, a subset of `rewardRemaining` equal to the sum of each live slot's unpaid maximum. Reserve `C` on booking or direct admission, never again on conversion. Subtract delivery as booked, clear any unused reservation on each terminal path and release an expired booking in full. Enforce `reserved ≤ rewardRemaining`. No reservations in pool arithmetic beyond seat counts.

**Close exactly once.** Require admissions ended, no live bookings or unresolved entries, and for a pool a sealed denominator with no remaining allocations. No dependency on anyone withdrawing. Turn the remaining balances into credits in a single internal transition:

```text
sponsorRefund  = (B - E) + (F(B) - F(E)) + (S - tipsBooked)
rebateHeld     = Rmax(E)
feeSinkCredit  = F(E) - rebateHeld
rebateDeadline = closeTime + 30 days
```

Zero the three source buckets. Set the closed bit before any further operation. The burn discount can be exercised until the rebate deadline. Anyone can then release the unused reserve to the fee recipient. No expiry on already credited earnings. A creator returning a year later may still withdraw.

**Withdraw separately.** Anyone can call `withdrawFor(account)` to send that account's entire credit to the exact stored address, never to the caller. Require a nonzero balance. Debit before transferring, use a reentrancy guard and a checked exact transfer. Failure reverts only that withdrawal, preserving the credit. A blocked agency cannot hold up another creator, a refund or closing. Avoid “withdraw all participants” loops. Encourage recoverable smart accounts at enrollment. A lost externally owned key has no DAO recovery backdoor.

### Worked ledger with unused inventory

A 100-seat fixed round pays up to 100 per clip, including 20 on delivery. Delivery and measurement tips are 0.05 and 0.10. Ninety clips register, 80 pass delivery, 70 earn a 60 bonus and ten of those delivered earn zero bonus. All 80 measurement paths finalize.

| Item | Calculation | USDC |
|---|---|---:|
| Deposited | 10,000 rewards + 600 fee capacity + 15 work | 10,615.00 |
| Gross earned | 80 × 20 + 70 × 60 | 5,800.00 |
| Keeper work | 90 × 0.05 + 80 × 0.10 | 12.50 |
| Gross protocol fee | 6% × 5,800 | 348.00 |
| Refund at close | 4,200 + 252 + 2.50 | 4,454.50 |
| Included in the fee, available for discount | 2% × 5,800 | 116.00 |
| Immediately available to the protocol | 348 − 116 | 232.00 |

Check the deposit once, counting each destination once. **5,800 + 12.50 + 4,454.50 + 116 + 232 = 10,615.** If every clip used a 20% route, the 5,800 splits into 4,640 for creators and 1,160 for agencies before any assignments. A rebate changes who receives part of the 348. It never changes the 5,800.

## 9. KLIPD and fees

### Recommendation

Use **fixed-supply governance plus an optional burn for discounts on actual, earned platform fees**. The buyer of the service has a reason to acquire KLIPD even if they never vote. The holder can instead lock it and vote. Creators, sponsors, developers and judges can use the system with zero tokens. The vault never needs the market price.

| Alternative considered | Reason for the decision |
|---|---|
| Mint more KLIPD as USDC revenue arrives | The reserve belongs to whoever has enforceable redemption rights. Without redemption there is no price floor. With redemption, reserves have a new liability and need liquidity rules. Minting also dilutes voters. |
| Voting rights alone | Simple and useful for control, but gives a repeat sponsor little operational reason to obtain the token. |
| Continuous protocol buyback | Can spend real income on thin markets and requires execution, liquidity and price safeguards. It competes with audits and operations. |
| **Burn for fee savings** | Sponsors decide when the saving exceeds the cost. Exposure is capped at a portion of their own fee, and the contract never swaps out escrow. |

### Exact burn mechanism

Issue a fixed genesis supply, illustratively **100 million KLIPD with 18 decimals**, no further mint function, no transfer tax, no rebasing, no privileged seizure. The number of units is a denomination choice. Token ownership confers no redemption against the treasury, automatic income, insurance or guaranteed appreciation.

Each round pins a quote `K` in **token base units per micro-USDC of discount**. An illustrative 10 KLIPD per USDC rebate means `K = 10^13`. Allow only positive integer quotes in a published bounded range. If no quote is offered, set `r = 0` and omit token interaction. Burn only after close and only at the sponsor's initiative.

```text
redeemDiscount(d, maxBurn)
    require caller is sponsor, round closed, now < rebateDeadline
    require 0 < d <= rebateHeld
    cost = d × K                          // checked integer multiplication
    require cost <= maxBurn
    rebateHeld -= d
    credit[sponsor] += d                  // also increment totalCredit
    KLIPD.burnFrom(sponsor, cost)         // exact allowance, atomic on failure
```

Use the pinned immutable token with standard allowance consumption and direct total-supply reduction. Assert the burned amount and supply delta. No permit granting arbitrary spending by a relayer. Discount failure cannot block any other exit. At `now ≥ rebateDeadline` anyone may convert all residual `rebateHeld` into `FeeSink` credit. No race at equality.

In the worked round the full discount burns **1,160 KLIPD** to recover **116 USDC**. If acquired for 0.04 USDC each, the tokens cost 46.40 and the sponsor saves 69.60 before trading costs. At 0.12 each the cost is 139.20. A rational sponsor skips it. **0.10 is the indifference price for this one quote, not a floor, peg or forecast.** Existing holders also give up the alternative of selling or voting those tokens.

The discount comes from a fee already funded by that sponsor. A sponsor paying itself 100 of gross rewards still spends at least 4 in protocol fees at the reference rates, plus any work and token cost. No points, volume rebates in newly minted tokens, referral emissions or token-weighted promotion rewards. No protocol promise to buy a seller's KLIPD. If a treasury grant pays people by raw volume it would recreate the farming incentive. Prohibit that in grant policy.

### Economics at scale

| Gross creator and agency awards per month | Gross fees at 6% | Maximum sponsor discounts | Net protocol fees if all discounts used | Tokens burned at illustrative quote if all used |
|---:|---:|---:|---:|---:|
| 100,000 USDC | 6,000 | 2,000 | 4,000 | 20,000 |
| 1,000,000 USDC | 60,000 | 20,000 | 40,000 | 200,000 |
| 10,000,000 USDC | 600,000 | 200,000 | 400,000 | 2,000,000 |

These are conditional arithmetic scenarios. The last row would consume 24 million tokens in a year at that quote and take-up. It cannot continue indefinitely with a fixed supply. Scarcity can price out the discount. When liquidity disappears, sponsors simply pay the gross fee. There is no requirement to manufacture liquidity or reissue burned tokens. Publish gross awards, earned fees, realized discounts, outstanding rebate reserves, actual burns, treasury spending and concentrations as separate metrics.

Use net fees to build an operating reserve for security, maintenance, audits, common infrastructure and grants. Target a runway based on documented spending, for example twelve months, and publish actual months covered. This is a DAO budget, not collateral for user claims. Economic viability requires net fees to exceed subsidized costs. At 1 million monthly awards and full redemption, a 50,000 monthly operating budget loses 10,000. At a 4% net rate its break-even is 1.25 million, before additional variable costs. Lower fees only after measuring total cost per successful clip.

## 10. Governance

### What a vote can buy

A captured DAO should be able to make poor decisions about its own future products and spend a bounded amount of its own earned money. It must never be able to change a payout that a creator has already signed up for. Enforce this by omitting privileged vault methods. A governance promise alone is insufficient.

| Decision | Allowed scope |
|---|---|
| Factory fee | Gross `f` between 400 and 600 bps, `0 ≤ r ≤ min(200, f − 400)`. Both snapshotted at creation. No increase above the factory ceiling. |
| Burn quote | New rounds only. Example hard range `10^10…10^15` base units per micro-USDC. Maximum 25% relative change once per 30 days. A new quote never changes old rebates. |
| New verifiers, judges, frontends | Publish warnings, recommendations and independent releases. Sponsors select and pin actual policies. No mandatory directory. |
| Treasury | Execute exact USDC grants to named recipients after a vote and timelock. No arbitrary calls, approvals, leverage or borrowing. |
| Suspected incident | Anyone can publish a signed warning. Clients can stop recommending a template. Users can fund another release. No universal switch can freeze withdrawals. |
| Forbidden even by unanimous vote | Minting, vault upgrades, post hoc rejection, changing signed commissions or limits, sweeping principal or credits, redirecting refunds, bypassing the delay. |

Implement a restricted executor, with a fixed treasury and parameter controller as its only targets. Validate selectors, arguments and code dependencies at execution. No self-call path that shrinks the minimum timelock or changes roles. Use permissionless execution once queued. Require a fresh valid vote after a proposal expires. Remove deployer privileges at deployment and prove that with role queries and negative tests. [OpenZeppelin Governor and Timelock](https://docs.openzeppelin.com/contracts/5.x/governance) supply useful components, but their configurable powers must be constrained explicitly.

**Treasury limiter.** In each fixed 30-day epoch, snapshot the available treasury USDC at first use. Cap aggregate executed grant outflow at one twelfth of that balance, rounded down. Debits count even if sent to another DAO-controlled wallet. No reset on fresh deposits or new proposals in the epoch. Protect against double spending at a boundary by also checking current and previous epoch grants together against a two-epoch ceiling of one sixth of the previous epoch opening balance when the previous epoch was used. Skip the rolling check when that epoch was empty. Enforce in the treasury itself, including for batched requests. This deliberately slows large expenditures and does not prevent sustained capture over many votes.

### Voting that survives a declining supply

Use nontransferable receipts for actually locked KLIPD, with historical delegated vote and eligible-supply checkpoints on the same [ERC-6372 clock](https://eips.ethereum.org/EIPS/eip-6372). Use [ERC-5805](https://eips.ethereum.org/EIPS/eip-5805) delegation semantics. No token and receipt double vote. Keep one unit of voting weight per locked token. A plain lock is easier to audit than a decaying curve with weekly global updates.

1. Deposit into a pending position. After 14 days anyone can activate its voting weight. A top-up has its own maturation time. Pending amounts carry no votes.
2. Requesting exit removes current voting power immediately. Withdrawal is possible 35 days later. Historical proposal weights stay intact. Reentry has a fresh wait. No transferable lock receipts or flash activations.
3. Proposed settings are a 2-day voting delay, 7-day voting period, at most one 2-day extension for late quorum, 14-day immutable minimum execution delay and 7-day execution window. Queue within 24 hours of passage. Count at a historical snapshot. Submission threshold is 0.5% of eligible locked supply. Use a positive minimum and round thresholds up.
4. Require at least 20% of eligible locked weight participating and at least 2% of outstanding KLIPD in affirmative votes. Require two thirds of decisive votes in favor. Count abstentions for participation only. Snapshot the token supply as well as locked weight. Reject empty electorates.
5. If too few holders participate, the DAO stalls. Existing rounds, new rounds on current settings, credits, token burns on existing terms and permissionless timeouts continue. A borrowed long-term position or colluding delegates can still influence policy.

**Genesis is a distribution decision.** For simulation, test a 100 million allocation of 50% to broadly distributed independent participants, 20% to a four-year ecosystem grant vault, 15% to contributors with a one-year cliff inside four-year vesting, 10% to long-term partners on the same vesting and 5% to published liquidity arrangements. No unvested votes, hidden mint role or founder-controlled delegate by default. Do not use trading volume or campaign spend as the allocation key. Publish the recipient commitments, eligibility criteria, related parties, vesting code and concentration simulation. The percentages are a scenario, not a verified fair distribution or an instruction to sell tokens. Model capture by actual beneficial owners before using them.

**Legal review.** A burn facility does not establish the legal treatment of a token. Review issuance, offers, marketing, DAO control, hired reviewers, advances, privacy, copyright, sanctions and cash-out arrangements by jurisdiction. For US-facing activity consider the [SEC's transaction guidance](https://www.sec.gov/resources-small-businesses/capital-raising-building-blocks/transactions-involving-crypto-assets). For Malawi, verify applicable payment, financial-services and foreign-exchange rules against [Reserve Bank of Malawi notices](https://www.rbm.mw/MediaCenter/PressReleases/) with local counsel and licensed partners. Do not present onchain access as authority to operate a mobile-money or exchange business.

## 11. Implementation contract

### Minimal callable surface

The following is interface-level pseudocode. Keep validation and settlement logic in the fixed template. Store packed, bounded records and emit the full typed commitments. Keep separate ABIs for modes where a method would otherwise create an invalid path.

```solidity
// Factory
createRound(Terms terms, bytes policy, bytes32 salt, uint256 maxDeposit)
    returns (address vault)

// Vault admission
book(Booking intent, bytes auth, bytes eligibility)
expireBooking(uint256 seat)
register(EntryIntent intent, bytes auth, bytes admissionEvidence, bytes routeConsent)
    returns (uint256 entry)
invalidateNonces(uint256 word, uint256 mask)

// Facts, review and optional financing
report(uint256 entry, Facts facts, bytes proof)
support(uint256 entry, uint256 amount)
openCase(uint256 entry, Leg leg, Reason reason, bytes32 evidence)
addEvidence(bytes32 caseId, bytes32 commitment)
recordVote(Ballot ballot, bytes signature)
appeal(bytes32 caseId, bytes32 evidence)
sellBonus(Assignment deal, bytes creatorAuth, bytes buyerAuth)

// Permissionless state transitions
resolveDelivery(uint256 entry)
finish(uint256 entry)
sealPool()
allocate(uint256 entry)
close()
redeemDiscount(uint256 microUSDC, uint256 maxBurn)
expireDiscount()
withdrawFor(address beneficiary)

// Read-only integration helpers
previewEntry(EntryIntent intent)
previewAward(uint256 entry)
nextAction(uint256 entry)
ledger()
creditOf(address beneficiary)
```

**Constructor constraints.** Enforce explicit per-template maxima. For a reference build use up to 100,000 seats, a budget of up to 10 million USDC per vault, 30 days of admissions, 64-bit seconds and counts for individual social metrics, 128-bit stored USDC quantities with checked bounds and 256-bit intermediate and aggregate math. For support and all incoming cash, check headroom before transfer. Bound every tip, bond, signed quote, price and cumulative bucket at funding or deposit. Reject any configuration whose worst-case aggregate might overflow, including simultaneous case deposits. Keep lifetime entry and reservation IDs in full-width counters. Set proof byte and gas limits per audited adapter from worst-case fixtures. These ceilings bound damage per vault. They do not bound total exposure across clones.

**Authorization.** Default to the funding caller's own account and exact token approvals. A factory must never pull from an arbitrary address that once approved it. Require the funding sponsor to call directly, including through its own smart wallet. For relayed creator and agency actions use [EIP-712](https://eips.ethereum.org/EIPS/eip-712) with `name, version, chainId, verifyingContract`. Support [ERC-1271](https://eips.ethereum.org/EIPS/eip-1271) wallets at execution through bounded signature checks. Where a sender funds a bond or service, debit only that sender. For a signed advance debit only the named consenting buyer. Reject zero-address signers, high-s ECDSA signatures, wrong magic values and duplicate signers. Contract signatures can become invalid. Store the result of a consumed consent, never recheck it during a later withdrawal.

```text
EntryIntent(termsHash, creator, beneficiary, agency, agencyBps, accountKey,
            postKey, artifactHash, reservationId, nonce, deadline)
Assignment(termsHash, entryId, creator, buyer, price, maxNetBonus, nonce, deadline)
Ballot(termsHash, caseId, stage, voter, evidenceRoot, decision,
       reasonCode, rationaleHash, deadline)
```

In the reference template `beneficiary == creator` at registration. Bind the signed route to the same intent digest. Include the action type in every digest. For offline signatures use per-signer, per-purpose nonce bitmaps consumed exactly once, with cancellation. A copied valid transaction can complete the original action but cannot replace the beneficiary. Bind optional gas or relayer compensation explicitly or omit it. Optional [ERC-4337 sponsorship](https://eips.ethereum.org/EIPS/eip-4337) must never be required for withdrawal.

**Concurrency.** Each leg has a terminal bit and finite timestamps. Use monotonic counters for lifetime registrations, terminal entries, total finalized weight and completed allocations. Active reservations and remaining capacity are checked gauges that move in both directions. No action relies on ordering unrelated entries. At admission update seat, nullifier and route atomically. Updating a counter twice, reporting into a closed leg, selling a moved claim or sealing an unsettled pool must revert. Only the current state may authorize a transition. Protect all external mutating entry points with one guard and use private helpers for composition.

**Untrusted code.** Bound proof length, return data, signature counts and external-call gas. Check success, exact return shape, schema, expected context and all numeric bounds. Keep adapters read-only and off all exit paths. Reject a failed or malformed proof without creating an entry. Apply checks, effects and interactions, with explicit balance accounting for transfers. Use a pinned stable Solidity compiler and reviewed [SafeERC20](https://docs.openzeppelin.com/contracts/5.x/api/token/erc20), [signature utilities](https://docs.openzeppelin.com/contracts/5.x/api/utils/cryptography), [full-precision math and reentrancy protection](https://docs.openzeppelin.com/contracts/5.x/api/utils). Treat these as building blocks. Review the [Solidity security guidance](https://docs.soliditylang.org/en/latest/security-considerations.html).

**Fee collection.** Set `FeeSink` to the non-upgradeable restricted USDC treasury itself. Anyone calls `withdrawFor(FeeSink)` on a closed vault. The vault sends exactly the recorded credit, with no treasury call needed. A second collection after discount expiry may recover the remaining fee. Treasury bookkeeping reads its own received balance rather than trusting a vault to declare revenue.

**Logs.** Emit versioned `RoundCreated`, `Booked`, `BookingExpired`, `Registered`, `ReportAccepted`, `CaseOpened`, `EvidenceAdded`, `VoteRecorded`, `Appealed`, `CaseResolved`, `DeliveryResolved`, `Assigned`, `EntryFinished`, `PoolSealed`, `Allocated`, `Credited`, `RoundClosed`, `DiscountBurned`, `DiscountExpired` and `Withdrawn`. Include applicable immutable IDs, units, credited address, typed reason and cumulative totals. Emit operator and transaction references, never secrets. Expose public storage getters for every claim or timeout. Logs enable discovery. Contract state decides rights.

## 12. Capacity and operations

### Revenue, capital and load are different numbers

One 1 million USDC sponsorship and a million 1 USDC clips stress different parts of the system. Size the balance sheet by outstanding exposure, infrastructure by admissions, reports, disputes, withdrawals and bytes. Avoid a shared hot global balance, a single payout signer or a synchronously updated global leaderboard.

| Illustrative steady workload | Calculation | Implication |
|---|---|---|
| 1,000,000 fixed entries per 30 days | 0.386 entries/second on average | Low averages can hide large bursts at deadlines. |
| Five calls per entry | Registration, delivery, measurement report, finish, withdrawal | About 1.93 calls/second average, 38.6 at 20×. Excludes bookings, agency claims, failed transactions and disputes. |
| Hypothetical 1.2 million execution gas per entire entry | 1.2 trillion gas per 30 days | About 463,000 gas/second average, 9.26 million at 20×. Must be replaced by traces. |
| Hypothetical 3,000 bytes of transaction inputs per entry | 3 GB uncompressed per 30 days | Measure the actual compressed fee and proof sizes. A large proof may dominate cost. |
| 1% of entries disputed | 10,000 cases in 30 days | At five votes each, 50,000 primary ballots plus any appeals. Human review can become the bottleneck. |
| 1 million awards per month averaging 10 USDC | 10 million USDC in gross awards | At a 100 USDC cap and 30 days of occupied seats, up to 100 million USDC of nominal reward capacity is needed for that cohort. |

The last row is the cost of reserved capacity. If every slot stays committed 42 days at that arrival rate, maximum occupied capacity reaches about **140 million USDC** before service and fee buffers. Actual remaining escrow varies with early credits, synchronized admissions and round close times. Use smaller caps, shorter funded cohorts, separate high-performing tiers or fixed pools. Never solve idle capacity by lending user funds or accepting awards against a forecast.

### Keeping work bounded

- **Per entry.** O(1) local accounting, bounded proof validation and at most two bounded panels per disputed leg. No iteration over all campaigns, all creators or historical ballots. Enforce maximum inputs in bytecode. Benchmark worst-case paths against current block and transaction limits, including clone size and verifier deployment size.
- **Batching.** Offer a separate permissionless helper that calls individual entries with explicit item and gas caps, isolates failures and reports skipped IDs. A failed item must be retriable alone. Bind the keeper payment path so a helper cannot silently appropriate tips. If the helper becomes the recorded caller, it must have an explicit forwarding mechanism or forgo the tip by design.
- **High-volume proofs.** An optional immutable adapter may accept a validity proof of a batch of normalized statements. Commit to `(chain, adapter, policy, ordered leaf root, leaf count, window)`. Each leaf binds the exact vault, entry, facts and observation. Use distinct leaf and node prefixes, canonical indexes and proof depths. Publish the minimal permitted inputs and paths with redundant availability. A root alone credits nobody. The vault checks inclusion and local eligibility, then books a single entry. Direct equivalent proofs must remain admissible through the same deadline. Never require a designated batch publisher to close.
- **Replayable index.** Track `chainId, blockHash, txHash, logIndex`. Roll back to the common ancestor on reorg. Mark recent entries provisional. Reconcile finalized vault ledgers with a second RPC source and a replay from genesis. A public API may cache campaign rankings but holds no settlement key.
- **Mobile clients.** Publish ABI, typed data, test vectors, policy metadata and a small TypeScript/Kotlin client. Klipdcut or another editor can display the gross and net offer, export a rights manifest and open a wallet signature. Provide low-bandwidth receipt views, local encrypted drafts, queued retries and a plain contract withdrawal path. A gas sponsor can disappear without invalidating the creator's authorization.
- **Execution market.** Publish open-source indexers and keepers. Anyone can scan deadlines, simulate, settle and collect the listed tip. Monitor unpaid tips, unresolved count, oldest waiting entry, claim failures and gas-to-award ratio. Stagger closing dates and report windows. No business assumes gas is constant. Use current [Base network fee components](https://docs.base.org/specifications/transactions/network-fees), including L1 data and any operator fee.

### Budget by correlated risk

Sponsors and frontends should aggregate **remaining maximum exposure by dependency** across their own open rounds. For one verifier, add unpaid fixed caps plus the entire unallocated budgets of pools depending on that verifier. Count overlaps separately in scenario analyses. Do not claim five interfaces provide diversification if they all query the same API or trust the same signing key.

Example risk limit for a sponsor willing to lose at most 25,000 to a single measurement failure. Give that policy 250 slots with a 100 maximum unpaid exposure, or a 25,000 pool in total across its affected rounds. An optional immutable sponsor budget wallet can check those reservations on every new order and release them only from authenticated onchain terminal states. If the sponsor funds elsewhere, this is no longer a global limit. A public permissionless factory cannot stop independent sponsors from taking the same risk.

## 13. Failure analysis

| Failure or abuse | Enforced behavior | Residual risk or operator action |
|---|---|---|
| Platform purges views after delivery | Final count affects only bonus. Nothing can debit a withdrawn award. | Corrections after the agreed observation window are sponsor risk. |
| Purchased engagement survives all tests | Require declared evidence and allow bounded objections if enabled. | No universal organic-view proof. Limit exposure and prefer attributable value where possible. |
| Verifier bug or colluding signers | Awards stay inside immutable round limits. Honest observers can use any available permitted challenge. | A plausible false positive may settle. Stop new exposure and publish affected hashes. Existing rules cannot be repaired by a new admin. |
| Platform revokes access or report is unavailable | Missing performance produces zero. Delivery survives. Other accepted-edit rounds still work independently. | A creator can lose a legitimate bonus. Show the guaranteed delivery amount and risk before publishing. |
| Platform identity reused, old video or copied signature | Authenticate ownership, timestamps, scoped IDs, domain and nonce. | Account takeover and licensed duplicates across campaigns need separate handling. |
| Sponsor closes early or challenges everyone | No early sweep. Funded objections are per leg with absolute deadlines. | A well-funded adversary can still impose delay and buy influence. |
| Intermediary changes payee or takes multiple cuts | Consent digest, immutable route, bounded cut, one assignment. | Fake frontends can deceive a signer. Wallets must decode exact terms. |
| Last pool entrant or evidence publisher disappears | Anyone can finish on timeouts and allocate. Claims never need a privately held payout proof. | Someone must pay gas. Tiny awards can become uneconomical. |
| Base pauses or censors during a window | Fixed timestamp windows, multiple relayers and independent RPCs. Retry with lead time. | The clock can jump past a deadline. This version has no trusted outage clock. Missed inputs follow the disclosed default. |
| USDC issuer blocks an address, changes behavior or depegs | Internal credits persist and failed withdrawals revert atomically. No arbitrary alternate payment token. | Vault-level freeze can strand the whole round. Balances are denominated in USDC units. |
| DAO concentration or governance inactivity | Constrained executor, spending limits, snapshots, opt-in versions. | Treasury capture over time and manipulation of future recommendations remain possible. |
| Token has no buyers, market or burn capacity | Normal gross fees, rewards and refunds continue with no trade. | KLIPD can lose its entire market value. |
| Shared vault code is faulty | No module has routine cross-vault custody. Independent releases can stop adding exposure. | Identical code can fail in every clone. Immutability also precludes emergency fixes. |

**Incident procedure.** Publish the precise chain, factory, template, hashes, affected cutoff times and observed behavior. Stop automatic new funding in integrations. Preserve finalized evidence while respecting deletion obligations. Run read-only reconciliation. Document safe existing claims and permissions. Publish an independently reviewed replacement release if needed. Migration requires the owner of already withdrawn or uncommitted funds. Never make a “recovery” contract the new owner of pending user claims.

## 14. Deployment criteria

These are falsifiable checks on the complete proposed system. A successful calculation in this document is not evidence of deployed contract safety.

### Properties to test continuously

| Invariant | Required adversarial test |
|---|---|
| Every accounted unit is backed | Mix deposits, direct donations, reservations, fee discounts, bonds, court outcomes, assigned bonuses and failed transfers. Track the sum of all user credits outside the contract. |
| No double spend | Randomly permute terminal calls, allocation, advancing, nonce cancellation and repeated withdrawals. Booking conversion cannot reserve twice. |
| Reward bounds | For each fixed entry, agency plus creator plus buyer proceeds from escrow equal gross and never exceed the cap. For a pool, sum of allocated prizes never exceeds `B`. |
| Conservation at close | With no active bonds, sponsor refund plus gross plus keeper tips plus earned fee equals initial deposit. Advance and dispute cash must balance separately. |
| Liveness | From every reachable state stop sponsor, platform, token, indexer, oracle and DAO participation. Advance past all deadlines. Show a bounded permissionless sequence using stored IDs to book all debts and refunds, given chain progress and callers. USDC transfer success is a separate assumption. |
| Clock safety | Test every boundary at minus one second, equality and plus one second. Skip entire windows. Submit an objection just before cutoff, skip votes, exercise appeal, expire rebate. |
| No silent escalation | Reject changed adapter, proof policy, route, related action type, wrong-chain signatures, stale authorization, unsupported source and forged receipt. Verify that no timelock action can reach principal. |
| Economic stress | Simulate 0% and 100% utilization, one winner, 100% disputes, missing signers, no token liquidity, all discounts redeemed, long-term vote concentration and service costs above fees. |

Use [Foundry invariant testing](https://www.getfoundry.sh/guides/invariant-testing) with handlers, independent integer accounting and stateful random sequences. Differentially test Solidity against an independent model. Add static analysis, formal checks of the ledger and terminal transitions, gas snapshots and fork tests with native USDC, including a blocked recipient. Test parser and circuit fixtures with independent implementations. Review all public inputs for unconstrained values. Negative fixtures must include similar field names, stale caches, alternate post owners, duplicate fields, invalid proofs and valid proofs of the wrong action.

### Arithmetic review of this draft

The companion script [Klipd_Accounting_Checks.py](Klipd_Accounting_Checks.py) runs with standard Python 3.10 or later. An independent integer model using seed `8453` checked 25,000 randomly parameterized fixed rounds and 25,000 pools, covering 312,014 simulated registrations. It varied admissions from zero through capacity, outcomes, rates, caps, splits, partial discount use, assignment destinations, tips and weights. The checks passed for reward bounds, cumulative commission rounding, split conservation, pool dust, total sponsor refunds and fee conservation. It also reproduced the worked examples. This exercise covered formulas only. It did not execute bytecode, model all case and booking interleavings, measure gas or establish security.

### Deployment evidence to publish

- A machine-readable manifest with chain, token, compiler and optimizer settings, source commit, bytecode hashes, clone target, constructor arguments, policy digests, proof keys, signer dependencies, signatures, role graph and immutable limits. Verify source on a public explorer and reproduce deployed bytecode from a clean build.
- A permissions test proving no deployer authority remains. Demonstrate payout and refund from an independent client with every Klipd-operated service offline. Demonstrate that an unrelated failed USDC transfer cannot interrupt it.
- A measured cost sheet by entry type and by dispute path. Include p50, p95 and worst observed gas, compressed bytes, verifier latency, authorized API capacity, worker economics, reorg recovery and catch-up time after 24 hours of no keepers. Stress the actual expected peak and a 20× burst against available chain capacity. Reduce admission limits or increase funded keeper incentives if the system cannot clear its deadlines.
- A provider-specific authorization and privacy assessment. Reproduce actual permitted responses and rejected fixtures. No social CPM template gets a verified label based on a mock or a plain signed hash.
- Independent contract, circuit and economic reviews, published findings and fixes, a funded disclosure program, incident rehearsal and explicit maximum exposure per dependency. Measure whether service and review providers will actually perform the advertised work.

### What survives from the original design

The open campaign market, USDC settlement, agency distribution, public rules, app independence and optional private analytics survive. The main changes are independent funded rounds, earned delivery pay instead of reversible advances, an exact pool denominator, enforceable evidence instead of opaque roots, finite adjudication, and sponsor-driven token demand. No points program, bridge, speculative reserve mint, pooled insurance promise, privileged launch operator or mandatory token purchase is required for a creator to earn USDC.

**The release test is simple to describe.** Two strangers can open and fulfill a funded order, challenge a disputed fact under known rules and collect the resulting balances with public software. If Klipd goes offline, neither has to ask it for a signature.
