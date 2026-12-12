# Klipd campaign analytics

**Experimental · Hardhat only · unaudited**
The lab uses synthetic observations and simulated signers. No wallet or platform login is needed. The versioned rules below have no measured bot-detection accuracy. They prioritize investigation. They never automatically invalidate a clip, deduct rewards, slash a creator or ban an account.

## Try a campaign

Run `npm run lab` from a checkout with dependencies installed. Open [the local campaign lab](http://127.0.0.1:4173), select a source, fund and register. Compare the spike-and-stop, continued growth, correction and no-data examples. Inspect the timeline before settlement. For a missing observation, select a signed correction and enter the verified replacement amount. The lab skips the bonded challenge and advances to day 43.

For a synthetic operator example, run `npm run oracle -- --example`. To analyze a local JSON packet, pipe it to `node scripts/analyze.js`. The CLI returns aggregate diagnostics and a commitment. Keep private evidence out of Git, CI, web logs and the lab. The CLI does not sign, post to a chain, or authenticate the origin of its input.

## Frozen rules

The factory requires the [policy manifest](oracle/policy.json) hash for the three fixed-award analytics modes. The hash is Keccak-256 over the UTF-8 output of JavaScript `JSON.stringify` on the parsed file in its published key order. The round commitment also binds mode, fees, campaign brief, operator set, review terms and award formula. Publish API version, authorization scope, exact sample time, custody, clock, coverage and qualifying breach definitions in the committed brief. Existing modes 0–3 retain their original semantics. New deployments have different bytecode.

| Bit value | Meaning | Condition |
|---:|---|---|
| 1 | Spike then flat | Cumulative views gain at least 100,000 in at most 60 seconds, followed by at least 900 seconds of identical observed counts. A gap over 60 seconds resets the detector. |
| 2 | Low engagement | Latest aligned likes + comments + shares divided by views is strictly below 0.5% and views are at least 10,000. Missing components disable this check. |
| 4 | View decline | An adjacent decrease of at least 1,000 views and at least 10% of the prior count. |
| 8 | Interaction decline | An adjacent decrease of at least 100 combined interactions and at least 25% of the prior total. |
| 16 | No suitable minute window | No usable high-resolution window. Coverage information only. |
| 32 | Engagement unavailable | No complete final interaction counters or too few views. Coverage information only. |

These are provisional cutoffs. Exactly 500 interactions at 100,000 views do not trigger bit 2. Ratio comparisons use integer cross multiplication. The displayed rate is truncated to basis points. A minimum-size filter limits noisy ratios on small clips. No assumption about the cost of purchased engagement enters the payment formula.

Each series covers one post, owner, platform and aligned counter scope. Provide strictly increasing provider observation times in Unix seconds and cumulative safe-integer counters. At most 60,000 points are processed in linear time. Never turn a polling interval into claimed source resolution. Delayed batch updates, missing data and provider corrections can resemble manipulation. The spike rule requires verified resolution of 60 seconds or finer. Unknown resolution disables it. Coarse observations can still support the decline checks. A real source may provide no usable series. Omit the series if diagnostics lack permission.

## Platforms and clocks

Time is relative to the registration block. Lower bounds are inclusive and upper bounds exclusive. All analytics submissions and creator requests close on day 40. New analytics rounds exclude pools because a contested weight could shift every payout.

| Mode | Eligible value | Permitted observation time |
|---|---|---|
| 4 · Instagram Reels | One Instagram-only lifetime organic `views` observation on the authorized Reel with crossposting excluded. | Day 32 to 33 |
| 5 · YouTube Shorts | `engagedViews` where both `creatorContentType` and `insightTrafficSourceType` equal `SHORTS`. Single post, 30 complete Pacific calendar days beginning at the first following midnight. | Day 34 to 39 for retrieval |
| 6 · TikTok One | Approved, authenticated per-post project report of non-Spark organic video views with other promotions checked against the brief. | Day 37 to 38 |

**Reels.** [Meta media insights](https://developers.facebook.com/docs/instagram-platform/reference/instagram-media/insights) distinguishes organic plays from totals including promotions. A metric can be missing or delayed. The reader stages ownership and views for the Instagram Login path. Require an authorized independent surface check. Reject crossposted or ambiguous data for this mode. A lifetime snapshot includes traffic through the sampling time. It cannot guarantee a 30-day cutoff.

**Shorts.** Use the [traffic-source report](https://developers.google.com/youtube/analytics/channel_reports) with [creator authorization](https://developers.google.com/youtube/analytics/reference/reports/query). Search and external referrals are outside this narrow offer. [Coverage gaps and suppression](https://developers.google.com/youtube/analytics/data_model) require a separate completeness check. Require evidence for the last date and any revised interval. For [bulk backfills](https://developers.google.com/youtube/reporting/v1/reports), replace an earlier file for the same interval. Never sum versions. The reader stages a targeted query only. Bulk coverage certification remains external. Clear [the actual developer use](https://developers.google.com/youtube/terms/developer-policies-guide), including compensation, private data and derived metrics, before use. Never pay viewers for engagement. Keep analysis within the permitted owner scope.

**TikTok.** [Display API](https://developers.tiktok.com/docs/en/tiktok-api-v2-video-query) only checks ownership here. [Spark Ads](https://ads.tiktok.com/resources/help/article/spark-ads) can increase counts on the original post. [TikTok One project reporting](https://ads.tiktok.com/resources/help/article/about-tiktok-one-campaign-reporting?lang=en) describes a separate organic field. The project adapter accepts a normalized verified envelope. It does not scrape a dashboard or assume that a general-purpose organic API exists. Without approved access and checks for other paid distribution, keep this mode disabled outside tests. Use the existing signed work receipt for delivery.

## Integration and trust boundaries

1. Bind the creator wallet to an authorized publishing account using a fresh session challenge. Verify the post, account, publication, rights and disclosure requirements. [identity](oracle/reports.js) derives mode-specific account and post commitments for the signed intent. The deterministic hashes permit linkage and can be guessed. Consider that risk before publishing any data. Different modes require separate source namespaces.
2. Stage data through [readers](oracle/readers.js) in a trusted operator service. Requests use fixed HTTPS origins, no redirects, bearer credentials, a response size limit and timeout. These functions return **incomplete** envelopes. Supply access tokens only in memory from an authorized secret store. They do not implement consent, credential refresh, independent evidence retrieval, sustained polling or authenticated parsing of arbitrary untrusted responses.
3. Verify coverage, source provenance, publisher and timing privately. Require the same post, publisher, API version, metric definition and reporting period for every correction. The [synthetic packet builder](scripts/fixtures.js) documents the expected shape. No operator should treat fields such as `complete`, `authorized`, `externalPromotionChecked` or `coveredThrough` as evidence by themselves. Require a strict input gateway including duplicate-key rejection for production. Do not accept arbitrary packets at a signing endpoint.
4. Use an independent random 32-byte salt for each packet. Keep the exact package available to authorized reviewers for the permitted retention period. The [report builder](oracle/reports.js) hashes deterministic, recursively key-sorted JSON, then commits to the revision, flags and salted root. It verifies entry identity, recomputes the EIP-712 context and digest locally, and compares them to the vault. Operators must independently validate chain, factory, code and terms. Use `prepareReport` to inspect typed data, then `assembleProof` with four distinct approved signatures from the five precommitted keys. Any relayer may submit `vault.report`.
5. Prepend the 96-byte ABI tuple `(uint48 revision, uint8 flags, bytes32 root)` to the four sorted signatures. The signed observation binds its hash. The court checks signatures, allowed bits, clocks and increasing revisions. It records the latest result and emits `SignalRecorded`. Raw timelines, API credentials and private evidence stay offchain. Flags, eligible counts, account commitments and history are public. A colluding quorum can misstate them. Operators, rather than the EVM, evaluate the underlying counters.
6. The revision is a strictly increasing Unix issuance second, at least the observation time and no later than the current block. Only sign for a genuine newer source revision or verified correction. Same-second conflicts require investigation. Reels and TikTok corrections must preserve the original observed timestamp. Shorts retrieval time may advance for the same closed period. Both higher and lower replacements are possible. The first authorized worker keeps the proof-order bounty even after a correction.
7. A creator may call `requestCorrection(entryId, evidenceCommitment)` once from day 30 until day 40, including for zero or absent measurements. This emits a request and neither buys a favorable update nor extends the clock. The operators must supply an admissible reading. An unresolved absence leaves zero bonus and preserves earned delivery. At day 40, positive qualifying measurements with review enabled enter the ordinary three-day objection period. The two existing panels can reject or reverse a supported challenge. With an appeal, the outer deadline is day 49. No report can be corrected after cutoff. A late omission, operator outage or dishonest committee remains a risk.

## Review and appeals

Use [reviewQueue](oracle/queue.js) to inspect one vault in pages of up to 250 entries. Pass the first page’s block number to subsequent calls as `blockTag` and iterate from `next` until null. Call `accounts(pages)` on that ordered snapshot to group current warnings by account. Two flagged entries set a repeat marker within that campaign. Rebuild after a revision. Missing observations and correction requests can appear without counting as account flags. Historical onchain records remain visible.

Prioritize cases by potential payment difference, while also auditing a random sample of unflagged activity. Never treat an unusual curve, ratio or account association alone as a breach. Only submit a bonded objection with independent evidence matching an allowed reason in the signed campaign terms. Review panels are trusted to apply those requirements. Their judgments are not cryptographic proof of manipulation.

## Before any live use

All platform responses and signers have been simulated. Verify app permissions, applicable platform terms, disclosure, consent, deletion, legal scope, API semantics, key independence and actual sampling granularity. Benchmark false holds and missed cases separately for each platform and campaign type. Test real data with permission and no money at stake, then rehearse on Base Sepolia. Independent security review is outstanding. No Chainlink or UMA execution is involved in this version.
