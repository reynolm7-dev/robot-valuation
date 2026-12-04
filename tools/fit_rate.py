"""Fit a declining-balance depreciation rate to sold comparables.

Model: price / price_when_new = (1 - rate) ** age
Fit:   least squares on log(share of new) against age, through the origin
       (a new robot is worth 100% of its new price at age 0).

Usage: python3 tools/fit_rate.py ../robot-valuation-data/data/cobot-comparables-verified-2026-11-30.csv --as-of 2026
"""
import csv, math, sys, argparse, statistics

# Price when new per model. UR3e comes from a new unit listed on eBay (see the CSV);
# UR5e is a third-party reseller estimate, because Universal Robots doesn't publish list prices.
NEW_PRICE_USD = {"UR3e": 24950, "UR5e": 35000}

def year_of(s):
    s = s.strip()
    if "-" in s:
        a, b = s.split("-", 1)
        if a.isdigit() and b.isdigit():
            return (int(a) + int(b)) / 2
    return float(s) if s.isdigit() else None

def load(path, as_of, new_prices):
    points = []
    for r in csv.DictReader(open(path, newline="")):
        if r["price_type"] != "sold" or r["currency"] != "USD":
            continue
        y, newp = year_of(r["year"]), new_prices.get(r["model"])
        if y is None or newp is None:
            continue
        age = as_of - y
        if age <= 0:
            continue
        points.append((r["model"], age, float(r["price"]) / newp, float(r["price"])))
    return points

def fit(points):
    sxy = sum(a * math.log(s) for _, a, s, _ in points)
    sxx = sum(a * a for _, a, _, _ in points)
    return 1 - math.exp(sxy / sxx)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("csv")
    ap.add_argument("--as-of", type=float, default=2026)
    args = ap.parse_args()

    pts = load(args.csv, args.as_of, NEW_PRICE_USD)
    print(f"{len(pts)} sold data points used:")
    for m, a, s, p in pts:
        print(f"  {m:5s} age {a:4.1f}  ${p:>8,.0f}  {s:6.1%} of new  -> implied {1 - s ** (1 / a):5.1%}/yr")
    rate = fit(pts)
    print(f"\nBest-fit rate: {rate:.1%} per year")

    # Sensitivity: the UR5e new price is an estimate, so refit across a plausible range.
    for ur5e_new in (30000, 35000, 40000):
        alt = load(args.csv, args.as_of, {**NEW_PRICE_USD, "UR5e": ur5e_new})
        print(f"  if a new UR5e costs ${ur5e_new:,}: {fit(alt):.1%} per year")

    # Sensitivity: leave one point out at a time.
    loo = [fit(pts[:i] + pts[i + 1:]) for i in range(len(pts))]
    print(f"  leave-one-out range: {min(loo):.1%} to {max(loo):.1%} per year")

    implied = [1 - s ** (1 / a) for _, a, s, _ in pts]
    print(f"  median of per-sale implied rates: {statistics.median(implied):.1%} per year")

if __name__ == "__main__":
    main()
