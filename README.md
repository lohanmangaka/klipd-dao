[![Klipd DAO illustrated white paper](docs/art/banner.png)](https://lohanmangaka.github.io/klipd-dao/)

# Klipd DAO

**A permissionless market for short-form video rewards on Base**<br>
Lohan Mangaka · Illustrated white paper v0.2 · 11 December 2026

[Read online](https://lohanmangaka.github.io/klipd-dao/) · [Download the PDF](https://lohanmangaka.github.io/klipd-dao/Klipd-DAO-Whitepaper.pdf) · [Read the Markdown](WHITEPAPER.md)

A creator should know how much a sponsor has committed before spending hours on an edit. Klipd proposes funded USDC campaign slots, separate delivery and performance payments, and public deadlines for disputes and refunds.

**Status — local testing only.** The Solidity implementation and interactive Hardhat lab are available for review. This is unaudited software with simulated social data. There is no public deployment, token sale or deposit address.

## Run the local DAO

Use Node.js 22.22.1 with npm. No wallet, API key or real funds are required.

```sh
npm ci --ignore-scripts
npm test
npm run lab
```

Open [the local campaign lab](http://127.0.0.1:4173) after startup. Choose a commission, report views or simulate missing data, collect USDC credits, then vote on a treasury grant. The lab advances a private Hardhat clock. Stop with Ctrl+C.

[Implementation, test commands and release risks](IMPLEMENTATION.md) · [Solidity source](contracts/) · [Tests](test/) · [Continuous integration](https://github.com/lohanmangaka/klipd-dao/actions/workflows/protocol.yml)

## Review campaign activity

The lab offers separate Instagram Reels, YouTube Shorts and TikTok One policies. Try **One-minute spike then flat** and compare it with **Viral spike with continued growth**. A signed warning is a review lead. It cannot change a payout. Try a signed correction before finalization or recover a missing report.

Run `npm run oracle -- --example` for a synthetic CLI example. See [oracle rules, timing and limitations](ORACLE.md), [source readers](oracle/readers.js) and [onchain tests](test/analytics.test.js). No live credentials are needed for the lab.

## Explore the design

| Question | Read |
|---|---|
| Can a creator reserve a reward before editing? | [Funding and admission](Klipd_Protocol_Base.md#3-launching-a-campaign) |
| What if a platform removes views? | [Settlement rules](Klipd_Protocol_Base.md#4-settlement) |
| Who verifies the data? | [Evidence](Klipd_Protocol_Base.md#5-evidence-and-attribution) and [disputes](Klipd_Protocol_Base.md#6-disputes) |
| How does campaign arbitrage work? | [Agency margins and advances](WHITEPAPER.md#6-campaign-arbitrage-and-agencies) |
| What gives KLIPD utility? | [Fee discounts](Klipd_Protocol_Base.md#9-klipd-and-fees) and [governance limits](Klipd_Protocol_Base.md#10-governance) |
| What remains unproven? | [Failure analysis](Klipd_Protocol_Base.md#13-failure-analysis) and [deployment criteria](Klipd_Protocol_Base.md#14-deployment-criteria) |

## Reproduce the calculations

Run the model with Python 3.10 or newer. It uses the standard library.

```sh
python3 Klipd_Accounting_Checks.py
```

The model covers 25,000 fixed rounds and 25,000 pools using seed 8453. It checks award caps, commission splits, discounts, refunds and rounding. It does not test Solidity, real platform data or live network capacity.

## Review and contribute

Issues and pull requests are welcome. Please identify the section, describe the failure or improvement, and include a small reproducible example where possible. Use synthetic data. Keep account credentials, personal analytics and private campaign material out of public issues.

## Rebuild the illustrated edition

[WHITEPAPER.md](WHITEPAPER.md) supplies the text for the reader and PDF. [tools/figures.py](tools/figures.py) generates the vector artwork. Use Python 3.10 or newer and Node.js with npm. Run these commands at the root of the repository in a Python virtual environment.

```sh
python3 -m pip install -r tools/requirements.txt
npm install --no-save --no-package-lock playwright@1.62.1
npx playwright install chromium
python3 tools/figures.py
python3 tools/publish.py
```

The renderer checks that all nine chapters fit their pages. It also exports the cover preview and embeds links and bookmarks in the ten-page PDF.

## License

Copyright © 2026 Lohan Mangaka. The paper, specification and code are available under the [MIT License](LICENSE). The [Klipd](https://klipd.fun/) brand mark identifies the project. Inter is distributed under the [SIL Open Font License](docs/art/Inter-LICENSE.txt).
