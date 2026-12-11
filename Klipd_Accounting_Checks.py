"""Run with Python 3.10+ using python3 Klipd_Accounting_Checks.py.

Independent, deterministic checks of the arithmetic in Klipd_Protocol_Base.md.
This is a model of awards, fees, credits and refunds, not a Solidity test or audit.
It assumes all admitted entries reach a terminal state and all bonds are cleared.
"""
from fractions import Fraction
from random import Random

UNIT = 10**6
BPS = 10_000
SEED = 8453
TRIALS = 25_000


def share(amount, bps):
    return amount * bps // BPS


def check_round(rng, seats, pool):
    """Randomize terms and outcomes. All currency amounts are micro-USDC."""
    draw = rng.randint
    fee_rate = draw(400, 600)
    discount_rate = draw(0, fee_rate - 400)
    count = draw(0, seats)
    cap = rng.choice([1, 3, UNIT, draw(1, 10**12)])
    delivery = 0 if pool else draw(0, cap)
    rate, threshold = draw(1, 10**9), draw(0, 1000)
    budget = draw(1, 10**12) if pool else seats * cap
    delivery_tip = draw(0, UNIT)
    measure_tip = draw(0, UNIT)
    allocate_tip = draw(0, UNIT) if pool else 0
    if delivery == cap:
        measure_tip = 0
    service = seats * (delivery_tip + measure_tip + allocate_tip)
    earned = agency = creators = buyers = tips = 0
    reserved = 0 if pool else count * cap
    weights = []

    for _ in range(count):
        passed = draw(0, 2) != 0
        measured = passed and delivery < cap
        units = draw(0, 10**7) if measured and draw(0, 2) != 0 else 0
        tips += delivery_tip + measure_tip * measured
        if pool:
            weights.append(min(500_000, units) if units >= threshold else 0)
            continue

        cut = draw(0, 3000)
        assigned = draw(0, 1) if measured else 0
        first = delivery * passed
        last = min(cap - delivery, units * rate // 1000) if units >= threshold else 0
        assert 0 <= first + last <= cap
        fee_first = share(first, cut)
        fee_last = share(first + last, cut) - fee_first
        assert 0 <= fee_first <= first and 0 <= fee_last <= last
        assert fee_first + fee_last == int(Fraction((first + last) * cut, BPS))
        agency += fee_first + fee_last
        creators += first - fee_first + (last - fee_last) * (1 - assigned)
        buyers += (last - fee_last) * assigned
        earned += first
        reserved -= first
        assert 0 <= reserved <= budget - earned
        reserved -= cap - first
        earned += last
        assert 0 <= reserved <= budget - earned

    if pool:
        denominator = sum(weights)
        rng.shuffle(weights)
        for weight in weights:
            prize = budget * weight // denominator if denominator else 0
            commission = share(prize, draw(0, 3000))
            agency += commission
            creators += prize - commission
            earned += prize
            tips += allocate_tip
        if denominator:
            assert 0 <= budget - earned < sum(w > 0 for w in weights)
        else:
            assert earned == 0

    assert reserved == 0 and 0 <= earned <= budget and 0 <= tips <= service
    assert agency + buyers + creators == earned and min(agency, buyers, creators) >= 0
    fee_budget = share(budget, fee_rate)
    deposit = budget + fee_budget + service
    fee = share(earned, fee_rate)
    refund = budget - earned + fee_budget - fee + service - tips
    rebate = share(earned, discount_rate)
    remaining = rebate
    for _ in range(3):
        remaining -= draw(0, remaining)
    used = rebate - remaining
    treasury = fee - rebate + remaining
    assert used + treasury == fee and treasury >= share(earned, 400)
    assert refund >= 0 and deposit == refund + earned + tips + used + treasury
    assert used * 10**13 * UNIT == used * 10 * 10**18
    return count


def worked_examples():
    budget = 10_000 * UNIT
    earned = (80 * 20 + 70 * 60) * UNIT
    service = 15 * UNIT
    tips = 90 * 50_000 + 80 * 100_000
    deposit = budget + share(budget, 600) + service
    fee = share(earned, 600)
    refund = budget - earned + share(budget, 600) - fee + service - tips
    rebate = share(earned, 200)
    ledger = deposit, earned, tips, refund, rebate, fee - rebate
    expected_cents = 1_061_500, 580_000, 1250, 445_450, 11_600, 23_200
    assert ledger == tuple(cents * 10_000 for cents in expected_cents)
    assert deposit == sum(ledger[1:])
    prizes = [1000 * UNIT * w // 7 for w in (1, 2, 4)]
    assert prizes == [142_857_142, 285_714_285, 571_428_571]
    assert 1000 * UNIT - sum(prizes) == 2
    commission = share(80 * UNIT, 2000) - share(20 * UNIT, 2000)
    assert commission == 12 * UNIT
    assert 60 * UNIT - commission - 30 * UNIT == 18 * UNIT
    assert rebate * 10**13 == 1160 * 10**18
    assert rebate - 1160 * 40_000 == 69_600_000
    assert Fraction(50_000 * 100, 4) == 1_250_000


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O so all assertions are active.")
    worked_examples()
    random_source = Random(SEED)
    total = 0
    for use_pool in (False, True):
        registrations = sum(
            check_round(random_source, random_source.randint(1, 24), use_pool)
            for _ in range(TRIALS)
        )
        total += registrations
        mode = "pool" if use_pool else "fixed"
        print(f"{TRIALS:,} {mode} rounds passed with {registrations:,} registrations")
    print(f"All examples and {total:,} simulated registrations passed.")
