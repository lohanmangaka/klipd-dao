# Klipd DAO

**A permissionless market for short-form video rewards on Base**<br>
Lohan Mangaka · White paper v0.1 · 11 December 2026

[Read online](https://lohanmangaka.github.io/klipd-dao/) · [Download the PDF](https://github.com/lohanmangaka/klipd-dao/releases/download/v0.1/Klipd-DAO-Whitepaper.pdf) · [Read the Markdown](WHITEPAPER.md)

A creator should know how much a sponsor has committed before spending hours on an edit. Klipd proposes funded USDC campaign slots, separate delivery and performance payments, and public deadlines for disputes and refunds.

**Status — design proposal.** This repository contains the white paper, technical specification and an accounting model. It provides no live contracts, token sale, audited social integrations or deposit address.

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

The canonical paper is [WHITEPAPER.md](WHITEPAPER.md). To regenerate the HTML and PDF in `docs/`, install the dependencies in [tools/requirements.txt](tools/requirements.txt) and run `python3 tools/publish.py` on Linux with DejaVu Sans and DejaVu Serif installed.

## License

Copyright © 2026 Lohan Mangaka. The paper, specification and code are available under the [MIT License](LICENSE).
