"""Fit a yearly depreciation rate per category from comparables.csv in the private data repo, without needing prices when new.

Same-model records at different ages are compared with each other (a fixed effect per model):
    log(price) = a[model] + age * log(1 - rate)
so the unknown new price of each model drops out. Asking prices are first reduced by 30% (the desk's
default), and records without a year, flagged records and "new" listings are left out. Age is measured
at the sale date where there is one, otherwise at the data date (2026).

Run:  python3 tools/fit_rates.py          (prints the fit, with a bootstrap range by resampling models)
"""
import csv, math, os, random

# The price data lives in the private repo reynolm7-dev/robot-valuation-data, cloned next to this one.
# Set ASSAY_DATA to use another location.
DATA = os.environ.get("ASSAY_DATA") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "robot-valuation-data")
PATH = os.path.join(DATA, "data", "comparables.csv")
ASK_DISCOUNT = 0.30


def load():
    out = []
    for r in csv.DictReader(open(PATH)):
        if r["flag"] or r["price_type"] == "new" or not r["year"]:
            continue
        year = int(r["year"])
        at = int(r["date"][:4]) if r["date"][:4].isdigit() else 2026
        age = at - year + 0.5
        if age < 0 or age > 35:
            continue
        p = float(r["price"]) * (1 if r["price_type"] == "sold" else 1 - ASK_DISCOUNT)
        out.append((r["category"], r["model_key"], age, math.log(p), r["price_type"]))
    return out


def fit(rows):
    """Within-model regression of log price on age. Returns (slope, models used, records used)."""
    groups = {}
    for _, k, age, lp, _ in rows:
        groups.setdefault(k, []).append((age, lp))
    sxx = sxy = 0.0
    n = m = 0
    for pts in groups.values():
        if len(pts) < 2 or len({a for a, _ in pts}) < 2:
            continue
        ma = sum(a for a, _ in pts) / len(pts)
        ml = sum(l for _, l in pts) / len(pts)
        sxx += sum((a - ma) ** 2 for a, _ in pts)
        sxy += sum((a - ma) * (l - ml) for a, l in pts)
        n += len(pts)
        m += 1
    if not sxx:
        return None, 0, 0
    return sxy / sxx, m, n


def rate(slope):
    return 1 - math.exp(slope)


if __name__ == "__main__":
    rows = load()
    random.seed(1)
    for cat in ("arm", "cobot", "amr", "humanoid"):
        rs = [r for r in rows if r[0] == cat]
        b, m, n = fit(rs)
        if b is None:
            print(f"{cat:8s} not enough same-model records at different ages")
            continue
        keys = sorted({r[1] for r in rs})
        boots = []
        for _ in range(500):
            pick = [random.choice(keys) for _ in keys]
            sample = [r for k in pick for r in rs if r[1] == k]
            bb, mm, _ = fit(sample)
            if bb is not None and mm:
                boots.append(rate(bb))
        boots.sort()
        lo, hi = boots[int(0.1 * len(boots))], boots[int(0.9 * len(boots))]
        sold = sum(1 for r in rs if r[4] == "sold")
        print(f"{cat:8s} rate {rate(b):.1%} a year  (80% range {lo:.1%} to {hi:.1%})  from {n} records "
              f"of {m} models, {sold} of {len(rs)} dated records are sales")
