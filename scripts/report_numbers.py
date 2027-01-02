"""Recompute every number quoted in the report from the website's own data files
(data/*.bin + data/meta.json). Writes docs/report-numbers.md."""
import gzip, json
from pathlib import Path
import numpy as np, pandas as pd

ROOT = Path(__file__).resolve().parents[1]
META = json.loads((ROOT / "data/meta.json").read_text())

def load(name):
    raw = gzip.decompress((ROOT / f"data/{name}.bin").read_bytes())
    t = META["tables"][name]
    return pd.DataFrame({c["c"]: np.frombuffer(raw, dtype=c["t"], count=c["n"], offset=c["o"]) for c in t["cols"]}).astype("int64")

day, hour, legs, prop = (load(n) for n in ("day", "hour", "legs", "prop"))
# month and weekday are derived from the day of year (2024-01-01 was a Monday)
DATES = pd.date_range("2024-01-01", "2024-12-31")
for t in (day, hour, legs, prop):
    t["month"] = DATES.month.values[t.doy - 1]; t["dow"] = DATES.dayofweek.values[t.doy - 1] + 1
cube = hour.rename(columns={"dep_hour": "dep_hour"})
daily = day
NM = META["names"]; ORG = META["origins"]
out = []
def say(k, v): out.append(f"| {k} | {v} |")
pct = lambda a, b: round(100 * a / b, 1)

say("scheduled flights", f"{cube.f.sum():,}"); say("cancelled %", pct(cube.cx.sum(), cube.f.sum()))
say("departures 15+ late %", pct(cube.d15.sum(), cube.dn.sum())); say("arrivals 15+ late %", pct(day.a15.sum(), day.an.sum()))
# airlines
g = day.groupby("ci").sum()
pg = prop[prop.pb >= 1].groupby("ci").sum()
A = pd.DataFrame({"name": [NM[i] for i in g.index], "a15": 100*g.a15/g.an, "a60": 100*g.a60/g.an, "cx": 100*g.cx/g.f,
                  "mean": g.asum/g.an, "snow": 100*pg.d15/pg.n, "pass": 100*pg.car/pg.ins, "flights": g.f})
for k in ["a15", "a60", "cx", "mean", "snow", "pass"]: A["rk_" + k] = A[k].rank(method="min").astype(int)
out.append("\n### Airlines\n\n" + A.round(1).sort_values("a15").to_markdown(index=False) + "\n")
# snowball
l = legs.groupby("L")[["n", "d15", "dsum"]].sum()
for L, r in l.iterrows(): say(f"leg {L}: % dep 15+ late (n)", f"{pct(r.d15, r.n)} ({r.n:,}), mean {round(r.dsum/r.n,1)} min")
late, ok = prop[prop.pb >= 1], prop[prop.pb == 0]
say("after late incoming: next dep 15+ late (n)", f"{pct(late.d15.sum(), late.n.sum())} ({late.n.sum():,})")
say("after on-time incoming: next dep 15+ late (n)", f"{pct(ok.d15.sum(), ok.n.sum())} ({ok.n.sum():,})")
say("share of incoming late minutes passed on", pct(late.car.sum(), late.ins.sum()))
c = prop.groupby(["pb", "bb"])[["n", "d15", "ins", "car"]].sum()
out.append("\n### Propagation cells (pb x bb): % next dep late | % delay passed on | n\n")
for (pb, bb), r in c.iterrows(): out.append(f"- pb{pb} bb{bb}: {pct(r.d15, r.n)} | {pct(r.car, r.ins) if r.ins else '-'} | {r.n:,}")
fb = legs[legs.fb < 4].groupby(["fb", "L"])[["n", "d15"]].sum()
out.append("\n### By first-flight lateness (fb x leg): % dep late (n)\n")
for (f, L), r in fb.iterrows(): out.append(f"- fb{f} L{L}: {pct(r.d15, r.n)} ({r.n:,})")
mo = legs.groupby(["month", "L"])[["n", "d15"]].sum()
out.append("\n### Months: % dep late at leg 1 and 7, growth (pp)\n")
for m in range(1, 13):
    a, b = mo.loc[(m, 1)], mo.loc[(m, 7)]
    out.append(f"- month {m}: L1 {pct(a.d15, a.n)} · L7 {pct(b.d15, b.n)} · +{round(pct(b.d15, b.n) - pct(a.d15, a.n), 1)}")
ca = legs.groupby(["ci", "L"])[["n", "d15"]].sum()
out.append("\n### Airlines: % dep late leg 1 and leg 5 (growth)\n")
for i in sorted(legs.ci.unique()):
    a, b = ca.loc[(i, 1)], ca.loc[(i, 5)]
    out.append(f"- {NM[i]}: L1 {pct(a.d15, a.n)} · L5 {pct(b.d15, b.n)} · +{round(pct(b.d15, b.n) - pct(a.d15, a.n), 1)}")
# when
h = cube.groupby("dep_hour")[["d15", "dn"]].sum(); out.append("\n### Hours: % dep 15+ late\n")
out += [f"- {k}:00 {pct(r.d15, r.dn)} (n {r.dn:,})" for k, r in h.iterrows()]
dw = cube.groupby("dow")[["d15", "dn"]].sum(); out.append("\n### Weekdays\n"); out += [f"- dow {k}: {pct(r.d15, r.dn)}" for k, r in dw.iterrows()]
fr = cube[(cube.dow == 5) & (cube.dep_hour == 20)][["d15", "dn"]].sum(); say("Friday 20:00 % dep late (n)", f"{pct(fr.d15, fr.dn)} ({fr.dn:,})")
mh = cube.groupby("month")[["d15", "dn", "cx", "f"]].sum(); out.append("\n### Months: % dep late, % cancelled\n")
out += [f"- {k}: {pct(r.d15, r.dn)} · {pct(r.cx, r.f)}" for k, r in mh.iterrows()]
ap = cube[cube.oi < 40].groupby("oi")[["d15", "dn", "f"]].sum(); ap["r"] = 100*ap.d15/ap.dn
ap = ap.sort_values("r"); out.append("\n### Airports (top 40): % dep late, flights\n")
out += [f"- {ORG[k]}: {round(r.r,1)} ({r.f:,})" for k, r in ap.iterrows()]
wh = cube[cube.ci == NM.index("Southwest")].groupby("dep_hour")[["d15", "dn"]].sum(); out.append("\n### Southwest by hour\n")
out += [f"- {k}: {pct(r.d15, r.dn)} (n {r.dn:,})" for k, r in wh.iterrows() if r.dn > 0]
dd = daily.groupby("doy")[["f", "cx"]].sum(); dd["r"] = 100*dd.cx/dd.f
out.append("\n### Days with most cancellations (all airlines)\n")
out += [f"- doy {k} ({(pd.Timestamp('2024-01-01') + pd.Timedelta(days=int(k)-1)).date()}): {round(r.r,1)}%" for k, r in dd.sort_values("r", ascending=False).head(6).iterrows()]
j = daily[daily.doy == 201].groupby("ci")[["f", "cx"]].sum(); j["r"] = 100*j.cx/j.f
out.append("\n### 19 July by airline (% cancelled)\n"); out += [f"- {NM[k]}: {round(r.r,1)} ({r.f:,})" for k, r in j.sort_values("r", ascending=False).iterrows()]
dl = daily[daily.ci == NM.index("Delta")].groupby("doy")[["f", "cx"]].sum(); dl["r"] = 100*dl.cx/dl.f
out.append("\n### Delta 19-23 July, median day\n"); out += [f"- doy {k}: {round(dl.loc[k].r,1)}" for k in range(200, 206)]
out.append(f"- Delta median daily % cancelled: {round(dl.r.median(), 2)}")
(ROOT / "docs").mkdir(exist_ok=True)
(ROOT / "docs/report-numbers.md").write_text("# Numbers quoted in the report\n\nRecomputed by `scripts/report_numbers.py` from the website's data files.\n\n| Quantity | Value |\n|---|---|\n" + "\n".join(out) + "\n")
print("\n".join(out))
