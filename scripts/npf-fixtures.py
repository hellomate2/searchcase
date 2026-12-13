#!/usr/bin/env python3
"""Independent reference values for SearchCase's finance math, computed with numpy-financial.

Writes tests/fixtures/npf-reference.json. The vitest suite (tests/benchmarks.test.ts) checks the app's
own pmt / amortize / irr / seniorSchedule / DSCR against these numbers. Regenerate with:
    pip install numpy-financial && python3 scripts/npf-fixtures.py
The seed is fixed so the file is reproducible.
"""
import json, random
import numpy as np
import numpy_financial as npf

random.seed(20261212)
out = {"generator": "numpy-financial " + npf.__version__ + ", numpy " + np.__version__, "seed": 20261212,
       "pmt": [], "irr": [], "loans": [], "dscr": []}

# 1. PMT: rate, nper, pv -> payment (numpy returns a negative number for a positive pv)
for _ in range(200):
    rate = random.choice([0.0, random.uniform(0.0001, 0.03)])
    nper = random.randint(1, 360)
    pv = round(random.uniform(1e3, 5e6), 2)
    out["pmt"].append({"rate": rate, "nper": nper, "pv": pv, "pmt": float(-npf.pmt(rate, nper, pv))})

# 2. IRR: conventional flows (one sign change), 2-15 periods, wide return range
for _ in range(300):
    n = random.randint(2, 15)
    inv = random.uniform(1e4, 1e7)
    mult = random.uniform(0.05, 12.0)
    weights = [random.random() ** 2 for _ in range(n)]
    s = sum(weights) or 1.0
    flows = [-inv] + [inv * mult * w / s for w in weights]
    if random.random() < 0.3:  # bullet exit like an LBO
        flows = [-inv] + [0.0] * (n - 1) + [inv * mult]
    r = float(npf.irr(flows))
    if np.isnan(r):
        continue
    out["irr"].append({"flows": flows, "irr": r})

# 3. Monthly loans aggregated to years (what the model does for the senior loan)
for _ in range(100):
    principal = round(random.uniform(5e4, 5e6), 2)
    annual = random.uniform(0.03, 0.14)
    years = random.randint(1, 25)
    r = annual / 12
    n = years * 12
    per = np.arange(1, n + 1)
    ip = -npf.ipmt(r, per, n, principal)
    pp = -npf.ppmt(r, per, n, principal)
    rows = []
    bal = principal
    for y in range(min(years, 10)):
        i_y = float(ip[12 * y:12 * (y + 1)].sum())
        p_y = float(pp[12 * y:12 * (y + 1)].sum())
        bal -= p_y
        rows.append({"interest": i_y, "principal": p_y, "balance": max(bal, 0.0)})
    out["loans"].append({"principal": principal, "annualRate": annual, "years": years,
                         "monthlyPmt": float(-npf.pmt(r, n, principal)), "rows": rows})

# 4. Year-by-year DSCR for a deal with a conventional senior loan and no seller note
for _ in range(60):
    revenue = random.uniform(5e5, 3e7)
    margin = random.uniform(0.08, 0.35)
    growth = random.uniform(-0.05, 0.2)
    dmargin = random.uniform(-0.01, 0.01)
    price = revenue * margin * random.uniform(2.5, 7.0)
    equity_pct = random.uniform(0.1, 0.6)
    rate = random.uniform(0.05, 0.13)
    amort = random.randint(3, 10)
    hold = random.randint(1, 10)
    loan = price * (1 - equity_pct)
    r = rate / 12
    n = amort * 12
    per = np.arange(1, n + 1)
    pay = -npf.pmt(r, n, loan)
    dscr = []
    for t in range(1, hold + 1):
        ebitda = revenue * (1 + growth) ** t * (margin + dmargin * t)
        ds = pay * 12 if t <= amort else 0.0
        dscr.append(ebitda / ds if ds > 0.5 else None)
    out["dscr"].append({"revenue": revenue, "margin": margin, "growth": growth, "marginChange": dmargin,
                        "price": price, "equityPct": equity_pct, "rate": rate, "amortYears": amort,
                        "holdYears": hold, "dscr": dscr})

with open("tests/fixtures/npf-reference.json", "w") as f:
    json.dump(out, f)
print({k: len(v) for k, v in out.items() if isinstance(v, list)})
