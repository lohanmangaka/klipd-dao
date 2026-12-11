[![Klipd DAO illustrated white paper](docs/art/banner.png)](https://lohanmangaka.github.io/klipd-dao/)

# Klipd DAO

**A permissionless market for short-form video rewards on Base**

Lohan Mangaka · White paper v0.2 · 11 December 2026

## 1. A funded promise

A creator spends an afternoon cutting a video for a campaign that pays 1 USDC per thousand views. By the time the clip qualifies, other creators have exhausted the budget. The rate was public. The creator’s share of the budget was never reserved.

Klipd proposes a way to reserve that share before doing the work. A sponsor deposits USDC into a contract on Base. A creator reserves a funded slot, publishes an edit and earns a delivery payment. A second payment depends on a result measured under rules both parties can inspect in advance.

> A creator should be able to verify the maximum available reward, the evidence required and the last possible objection date before publishing a clip.

![Sponsor deposits into the vault, which pays the creator and refunds the balance.](docs/art/01-vault.svg)

### What the contract can guarantee

A vault can keep the sponsor from withdrawing committed funds. It can also prevent a creator from collecting twice. It cannot tell whether the person behind a video view was genuinely interested. That distinction shapes the design. Each campaign specifies how it measures a result and who can contest it.

### Scope of the proposal

Klipd combines independent campaign vaults, a market for verification work and limited token governance. The paper follows one campaign from funding to settlement, including what happens when a report never arrives. It describes a design under review. The contracts, social integrations and token have not been deployed as part of this publication.

## 2. Funding a campaign

A campaign consists of one or more funded rounds. Each round has its own vault with a fixed budget, admission period, evidence policy, payment formula and fee schedule. A sponsor adds capacity by opening another round. Existing creators keep the terms they accepted.

![One hundred funded places, with ninety registered and ten unfilled.](docs/art/02-capacity.svg)

### Two ways to allocate a budget

**Reserved awards.** A sponsor funds 100 places at up to 100 USDC each. The vault sets aside 10,000 USDC for rewards. Every accepted place has enough backing even if all 100 creators reach the maximum.

**Prize pool.** A sponsor deposits a fixed prize and specifies a measure of performance. After all entries resolve, a creator with 8% of the qualifying weight earns 8% of the pool, subject to rounding. A single qualifying entrant could win the entire prize. Creators accept a variable rate in exchange for broader participation.

### Who gets a place

Anyone can launch a campaign. Open rounds can accept completed posts in transaction order or offer reservations before production. A short reservation can require a refundable bond. If the creator misses the publication deadline, anyone can release the place and apply the posted expiry terms.

A sponsor can also issue invitations. Applications and limits must be visible before entry. An account limit can slow repeat submissions, but one person may control several accounts.

> A signed invitation alone does not reserve money. The creator checks the vault for a confirmed booking or registration.

## 3. Paying for delivery and results

Consider a reserved award with 20 USDC for a qualifying edit, plus 1 USDC per thousand qualifying views up to another 80 USDC. The contract calculates the two payments separately. The delivery payment becomes final after the applicable review window.

![For an accepted edit, the reward rises from 20 to 100 USDC at 80,000 views and stays flat.](docs/art/03-reward.svg)

A rejected delivery earns zero. An accepted edit earns 20 USDC even without a valid performance report. The bonus reaches its ceiling at 80,000 qualifying views. A clip with 150,000 earns the same 100 USDC total.

### What a correction costs

Suppose a clip shows 60,000 views in its first week. The platform later removes most of them. If the agreed final report shows 9,000 qualifying views, the creator earns 29 USDC. The sponsor does not have to recover a provisional payment from a wallet.

A platform outage can also remove a legitimate bonus. The delivery fee gives the creator a way to price that risk. A sponsor offering zero delivery pay places the full measurement risk on the creator.

### Closing the round

After each entry reaches a result, the vault records a balance for each recipient. Anyone can trigger payment to that address. One recipient’s failed transfer leaves other balances available. The sponsor can recover unused funds without waiting for creators to withdraw.

## 4. What counts as evidence

A sponsor chooses one of four ways to verify work. Each relies on a different source of evidence.

| Campaign basis | Evidence | Remaining dependency |
|---|---|---|
| Accepted edit | Both parties sign a delivery receipt | Client acceptance before signing |
| Attributed support | USDC received through a specific entry | Attribution may be coordinated |
| Verified report | A contract checks a proof of source data | Platform and proof system |
| Signed report | A named group attests to one report | Honesty of the signing threshold |

![The policy checks facts by proof or threshold signatures before applying the reward formula.](docs/art/04-evidence.svg)

### Binding a report to a clip

A report binds the campaign, creator, platform account, post identifier, measurement period and metric. A valid report for one clip cannot be reused for a different one. A hash can commit to a file, but the contract still needs a verified proof or the required signatures before it can pay.

The distinction matters for social data. [TikTok’s video query](https://developers.tiktok.com/docs/en/tiktok-api-v2-video-query) can establish which videos belong to an authorized user. A view count alone cannot establish organic reach. [YouTube’s developer policies](https://developers.google.com/youtube/terms/developer-policies) restrict how API clients use and retain data. Every integration needs permission for the particular reward rule it implements.

> A sponsor who wants measurable financial support can match 20% of actual USDC receipts. A clip that brings in 300 USDC earns 60, subject to the published cap.

## 5. Resolving a disagreement

The vault checks arithmetic, signatures and duplicate entries directly. A human panel may answer a narrower question, such as whether a clip contains an unauthorized copy of another creator’s edit. The sponsor must list permissible objections and identify the reviewers before anyone joins.

![Delivery resolves by day nine. A separate performance process ends by day forty-two.](docs/art/05-timeline.svg)

The clock starts at registration. Anyone can challenge delivery in the first three days. The decision is final by day 9. For a performance bonus, the creator submits a report during days 30–33. Challenges to a positive claim close on day 36. The final bonus or pool weight is determined by day 42.

### How a panel decides

Four of five primary reviewers must agree on a ground to reject a claim. Anyone may fund one appeal. Five of seven separate reviewers must agree to reverse the decision. If either panel fails to reach its threshold, the prior result stands. Reviewers cannot choose a different recipient or invent a payment amount.

### The cost of human review

The challenger prepays review costs and posts a bond. A failed challenge transfers the bond to the creator. A successful challenge returns it to the challenger. For a small award, the cost may exceed the amount in question. Such rounds can use objective rules alone.

Deadlines determine outcomes. A participant or a paid caller still needs to submit a transaction to record them. The design assumes the network is operating and someone is willing to call.

## 6. Campaign arbitrage and agencies

An agency can find a funded campaign, recruit creators and earn a margin on the work it coordinates. It might provide training, editing tools, distribution, verification or access to local payment services. One agency can work across many sponsors without holding their deposits.

A sponsor pays 2 USDC per thousand qualifying views. An agency offers creators 1.40 and retains 0.60. The creator signs the split before entering. The round must explicitly allow the 30% commission used in this example. The proposed default ceiling is 20%.

| Eligible views | Gross USDC | Creators | Agency |
|---|---:|---:|---:|
| 1,000 | 2.00 | 1.40 | 0.60 |
| 100,000 | 200 | 140 | 60 |
| 10 million | 20,000 | 14,000 | 6,000 |

These figures assume sufficient funded capacity and no binding entry caps. The agency column is gross revenue before its costs. The vault pays each side directly and permits only one commission layer.

![A two-USDC award splits into 1.40 for the creator and 0.60 for the agency.](docs/art/06-agency.svg)

### Buying a future bonus

An agency may also pay a creator 30 USDC today for the right to the creator’s future net bonus. If that claim settles at 48, the buyer makes 18 before costs. If the bonus is zero, the buyer loses 30. The creator keeps the advance. The sponsor’s vault releases no money early.

The assignment is optional and requires separate consent. A buyer must account for the possibility that a creator stops supplying evidence after receiving cash.

## 7. Following every USDC

The sponsor funds rewards, a fee reserve and a budget for settlement work. Proof production and monitoring may cost extra. The protocol charges its fee only on earned awards.

### A round with unused capacity

Of 100 available places, 90 register and 80 qualify for delivery. Seventy of those earn a 60 USDC bonus. The sponsor deposited 10,000 for awards, 600 for possible fees and 15 for settlement work.

![The entire 10,615 USDC deposit is accounted for across four destinations.](docs/art/07-ledger.svg)

| Destination | Calculation | USDC |
|---|---|---:|
| Creator and agency awards | 80 × 20 plus 70 × 60 | 5,800.00 |
| Settlement callers | 90 × 0.05 plus 80 × 0.10 | 12.50 |
| Gross protocol fee | 6% of 5,800 | 348.00 |
| Refund to sponsor | Unused awards, fees and work | 4,454.50 |
| Total accounted for | Original deposit | 10,615.00 |

### Keeping the promise solvent

Vault assets must cover unallocated funds, fee reserves, unpaid credits, bonds and discounts. An award moves the same amount from the reward budget to recipient credits. A withdrawal reduces the credit and the cash balance together.

> A vault can balance perfectly and still pay for a false report. Accounting and evidence require separate tests.

## 8. Why a sponsor might use KLIPD

The proposed KLIPD token has a fixed supply and two uses. Holders can lock it to vote on limited policy decisions. Sponsors can burn it to recover part of a fee they have already paid. A creator can earn and withdraw USDC without owning KLIPD.

### A decision a sponsor can price

In the previous round, the gross fee is 348 USDC. The proposed maximum discount is 2% of the 5,800 earned, or 116 USDC. The protocol receives at least 232. At an illustrative quote of 10 KLIPD per USDC of discount, the sponsor would burn 1,160 KLIPD.

![The sponsor can burn 1,160 KLIPD for a 116 USDC discount or let it expire.](docs/art/08-discount.svg)

| Cost per KLIPD | Cost of 1,160 tokens | Net saving before trading costs |
|---|---:|---:|
| 0.04 USDC | 46.40 USDC | 69.60 USDC |
| 0.10 USDC | 116.00 USDC | Zero |
| 0.12 USDC | 139.20 USDC | Skip the burn |

The vault fixes the quote at creation. For 30 days after closing, the sponsor can use some or all of the discount. Unused funds then become protocol fees. No exchange price feed or treasury trade is required.

### Limits of the mechanism

At high market prices, sponsors may stop burning tokens. At low demand, there may be little reason to buy them. A finite supply also limits cumulative burns. The quote establishes a sponsor’s break-even point for one round. It provides no price floor, right to treasury assets or assurance of appreciation.

## 9. Governance and scale

The DAO can allocate earned fees to security reviews, infrastructure and grants. It can change settings for future rounds within published limits. It cannot change a live round’s reviewer, reverse an award, spend campaign deposits or vote itself new tokens.

![Governance has authority over future policy and grants, never existing vault obligations.](docs/art/09-governance.svg)

The design delays voting power for new locks, records historical voting weight and imposes a minimum 14-day execution delay. Concentrated ownership can still influence spending. The vault itself enforces the limits on what voters can change.

### Capacity has two costs

One million registrations in 30 days at five calls each average 1.93 calls per second. A deadline burst at twenty times that average would require about 38.6. These are workload estimates. Real limits depend on proof sizes, [Base fees](https://docs.base.org/specifications/transactions/network-fees), transaction capacity and how quickly reviewers can work.

Capital may constrain the market first. One million simultaneous 100 USDC reservations require 100 million USDC of backing even if the average eventual award is only 10. Shorter rounds, smaller caps and prize pools reduce idle capital. Lending campaign funds would put the promise at risk.

### What remains to prove

The accounting model checks 50,000 simulated rounds. Live deployment still requires independent contract and proof audits, platform authorization, load testing, and legal review. [USDC issuer controls](https://www.circle.com/legal/usdc-terms) and network interruptions remain external risks.

The practical test is whether a sponsor and creator can settle the agreed work from a different application if Klipd itself goes offline.

[Technical specification](https://github.com/lohanmangaka/klipd-dao/blob/main/Klipd_Protocol_Base.md) · [Accounting model](https://github.com/lohanmangaka/klipd-dao/blob/main/Klipd_Accounting_Checks.py)
