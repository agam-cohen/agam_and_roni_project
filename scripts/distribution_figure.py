"""Distribution of departure delay (report figure). Input: data/work/flights_2024.pkl"""
import sys
from pathlib import Path
import numpy as np, pandas as pd, matplotlib
matplotlib.use("Agg"); import matplotlib.pyplot as plt
ROOT = Path(__file__).resolve().parents[1]
d = pd.read_pickle(sys.argv[1] if len(sys.argv) > 1 else ROOT / "data/work/flights_2024.pkl", )["dep_delay"].dropna().to_numpy()
med, mean, p90, p99 = np.median(d), d.mean(), np.percentile(d, 90), np.percentile(d, 99)
fig, ax = plt.subplots(1, 2, figsize=(11, 3.8), gridspec_kw={"width_ratios": [1.6, 1]})
bins = np.arange(-30, 245, 5)
ax[0].hist(np.clip(d, -30, 240), bins=bins, color="#fc8d59", edgecolor="white", linewidth=.5)
ax[0].set_yscale("log"); ax[0].set_xlabel("Departure delay (min), values beyond 240 shown in the last bin"); ax[0].set_ylabel("Flights (log scale)")
for v, lab, c in [(med, f"median {med:.0f}", "#1d2127"), (mean, f"mean {mean:.1f}", "#b30000"), (p90, f"90th pct {p90:.0f}", "#7f7f7f")]:
    ax[0].axvline(v, color=c, lw=1.4, ls="--", label=lab)
ax[0].axvline(15, color="#d9482b", lw=2, label="15 min = 'late' threshold"); ax[0].legend(frameon=False, fontsize=9, loc="upper right")
ax[0].set_title("Departure delay is strongly right-skewed (6.98 M departures)", fontsize=11, loc="left")
xs = np.sort(d)[::50]; ys = np.linspace(0, 1, len(xs))
ax[1].plot(np.clip(xs, -30, 240), ys * 100, color="#d9482b", lw=2); ax[1].axvline(15, color="#d9482b", lw=1, ls=":")
ax[1].set_xlim(-30, 240); ax[1].set_xlabel("Departure delay (min)"); ax[1].set_ylabel("% of departures at or below")
ax[1].set_title(f"Cumulative: {100*(d < 15).mean():.1f}% leave < 15 min late\n99th percentile = {p99:.0f} min", fontsize=10, loc="left")
for a in ax: a.spines[["top", "right"]].set_visible(False); a.grid(axis="y", alpha=.3)
plt.tight_layout(); out = ROOT / "docs/img/report/00_distribution.png"; plt.savefig(out, dpi=200); print(out, med, mean, p90, p99, (d >= 180).mean())
