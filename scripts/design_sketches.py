"""Hand-drawn style design-space sketches (report figures).
Draws the rejected alternatives and the selected design for each task with
real values from the website's data files. Output: docs/img/sketches/*.png
Font: Patrick Hand (Google Fonts, OFL) at fonts/PatrickHand-Regular.ttf if present."""
import gzip, json, sys
from pathlib import Path
import numpy as np, pandas as pd, matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib import font_manager
from matplotlib.patches import FancyBboxPatch, Rectangle, Circle

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs/img/sketches"; OUT.mkdir(parents=True, exist_ok=True)
for f in [ROOT / "fonts/PatrickHand-Regular.ttf", Path(sys.argv[1]) if len(sys.argv) > 1 else None]:
    if f and f.exists(): font_manager.fontManager.addfont(str(f))
META = json.loads((ROOT / "data/meta.json").read_text()); NM = META["names"]
def load(name):
    raw = gzip.decompress((ROOT / f"data/{name}.bin").read_bytes()); t = META["tables"][name]
    return pd.DataFrame({c["c"]: np.frombuffer(raw, dtype=c["t"], count=c["n"], offset=c["o"]) for c in t["cols"]}).astype("int64")
day, hour, legs, prop = (load(n) for n in ("day", "hour", "legs", "prop"))
DATES = pd.date_range("2024-01-01", "2024-12-31")
hour["dow"] = DATES.dayofweek.values[hour.doy - 1] + 1
cube, daily = day, day
OR4 = ["#fef0d9","#fdcc8a","#fc8d59","#d7301f"]
INK, GREY, RED, GREEN = "#2b2b2b", "#9a9a9a", "#a3241b", "#2f7d32"
ORRD = plt.get_cmap("OrRd"); PUBU = plt.get_cmap("PuBu"); DARK2 = plt.get_cmap("Dark2").colors

g = cube.groupby("ci").sum(); pg = prop[prop.pb >= 1].groupby("ci").sum()
A = pd.DataFrame({"a15": 100*g.a15/g.an, "a60": 100*g.a60/g.an, "cx": 100*g.cx/g.f, "mean": g.asum/g.an,
                  "snow": 100*pg.d15/pg.n, "pass": 100*pg.car/pg.ins, "vol": g.f}); A["name"] = [NM[i] for i in A.index]
SW, RP, AK = NM.index("Southwest"), NM.index("Republic"), NM.index("Alaska")

def frame(title, sub, foot):
    plt.xkcd(scale=.8, length=120, randomness=2)
    plt.rcParams.update({"font.family": ["Patrick Hand", "DejaVu Sans"], "path.effects": []})
    fig = plt.figure(figsize=(12, 9), dpi=170); fig.patch.set_facecolor("#fbfaf6")
    bg = fig.add_axes([0, 0, 1, 1]); bg.set_xlim(0, 1); bg.set_ylim(0, 1); bg.axis("off")
    for v in np.arange(0, 1, .025):
        bg.axhline(v, color="#e9e6dd", lw=.5, zorder=0); bg.axvline(v, color="#e9e6dd", lw=.5, zorder=0)
    bg.text(.03, .955, title, fontsize=25, color=INK, va="center"); bg.plot([.03, .97], [.93, .93], color=INK, lw=1.5)
    bg.text(.03, .905, sub, fontsize=14.5, color="#555", va="center")
    bg.text(.03, .03, foot, fontsize=13.5, color=INK, va="center")
    return fig, bg

def panel(bg, x, w, head, name, selected=False):
    col = GREEN if selected else "#666"
    bg.add_patch(FancyBboxPatch((x, .07), w, .80, boxstyle="round,pad=0.004,rounding_size=.008", fill=selected,
                 facecolor="#f3f8f1" if selected else "none", edgecolor=col, lw=3 if selected else 1.6))
    bg.text(x + .015, .845, head, fontsize=16, color=col, va="top")
    bg.text(x + .015, .808, name, fontsize=14.5, color=INK, va="top", linespacing=1.05)

def bullets(bg, x, y, items, good=False):
    for k, t in enumerate(items):
        cont = t.startswith("  ")
        bg.text(x + (.018 if cont else 0), y - k * .04, t.strip() if cont else ("+ " if good else "x ") + t, fontsize=12.5, color=GREEN if good else RED, va="top", linespacing=1.0)

def mini(fig, rect):
    ax = fig.add_axes(rect); ax.set_facecolor("none")
    for s in ax.spines.values(): s.set_color(INK)
    ax.tick_params(labelsize=8.5, colors=INK); return ax

# ---------------------------------------------------------------- Task 1
fig, bg = frame("TASK 1  DESIGN SPACE: WHICH AIRLINE IS REALLY RELIABLE?",
                "15 airlines × 6 reliability measures (late 15+, late 60+, cancelled, mean delay, snowball, delay passed on) + volume",
                "Justification: one view must show all six measures at once, so rank changes between measures are visible as crossings.")
panel(bg, .03, .29, "REJECTED A (our v1–v6 prototype)", "Scatter plot + slope chart\n(two measures at a time)")
ax = mini(fig, [.085, .53, .21, .19])
ax.scatter(A["mean"], A["a15"], s=A["vol"] / 4000, facecolors="none", edgecolors=GREY, lw=1.2)
ax.scatter(A.loc[[SW], "mean"], A.loc[[SW], "a15"], s=A.loc[SW, "vol"] / 4000, facecolors="none", edgecolors=INK, lw=2)
ax.text(A.loc[SW, "mean"] + .5, A.loc[SW, "a15"] + 1.2, "Southwest\nlooks average", fontsize=9.5)
ax.set_xlabel("mean arrival delay (min)", fontsize=9); ax.set_ylabel("% late 15+", fontsize=9)
ax2 = mini(fig, [.085, .30, .19, .13]); ax2.axis("off")
r1, r2 = A["mean"].rank(), A["a15"].rank()
for i in A.index:
    ax2.plot([0, 1], [-r1[i], -r2[i]], color=INK if i == AK else GREY, lw=2 if i == AK else .9)
ax2.text(-.05, -r1[AK], "Alaska 5th", ha="right", fontsize=9); ax2.text(1.05, -r2[AK], "11th", fontsize=9)
ax2.text(.5, 1.5, "rank by mean  →  rank by % late", ha="center", fontsize=9.5)
bullets(bg, .045, .255, ["only 2 of 6 measures at a time", "Southwest's snowball weakness is", "  hidden unless you pick those axes", "crowded bubbles: labels collide"])
panel(bg, .345, .29, "REJECTED B", "Six sorted bar charts\n(one list per measure)")
for j, (k, lab) in enumerate([("a15", "% late 15+"), ("cx", "% cancelled"), ("snow", "late after late plane")]):
    ax = mini(fig, [.37, .62 - j * .135, .24, .10]); s = A.sort_values(k).head(6)
    ax.barh(range(len(s)), s[k], color=["#555" if i == SW else "#cfcfcf" for i in s.index], edgecolor=INK, lw=.6)
    ax.set_yticks(range(len(s))); ax.set_yticklabels(s["name"], fontsize=7.5); ax.set_title(lab, fontsize=10, loc="left", pad=1)
    ax.set_xticks([])
bg.annotate("", xy=(.33, .69), xytext=(.33, .44), arrowprops=dict(arrowstyle="<->", color=RED))
bullets(bg, .36, .255, ["eye jumps between six lists", "the same airline sits at a", "  different row in every list", "no joint profile of one airline"])
panel(bg, .66, .31, "SELECTED DESIGN", "Parallel coordinates (\"up = better\")\n+ linked heat table", selected=True)
ax = mini(fig, [.69, .43, .25, .25]); ax.axis("off")
keys = ["a15", "a60", "cx", "mean", "snow", "pass"]; labs = ["late\n15+", "late\n60+", "cancel", "mean", "snow-\nball", "passed\non"]
N = (A[keys] - A[keys].min()) / (A[keys].max() - A[keys].min()); N = 1 - N
for i in A.index:
    c = DARK2[0] if i == SW else DARK2[1] if i == RP else None
    ax.plot(range(6), N.loc[i], color=c or GREY, lw=2.6 if c else .8, alpha=1 if c else .8)
for x, l in enumerate(labs): ax.plot([x, x], [0, 1], color=INK, lw=1); ax.text(x, 1.05, l, ha="center", fontsize=9, va="bottom")
ax.text(5.1, N.loc[SW, "pass"], "Southwest", color=DARK2[0], fontsize=10, va="center"); ax.text(5.1, N.loc[RP, "pass"], "Republic", color=DARK2[1], fontsize=10, va="center")
ax.text(-.3, 1.0, "↑ better", fontsize=9, color=RED, ha="right")
ax.add_patch(Rectangle((1.82, .55), .36, .47, fill=False, ec=RED, lw=1.3, ls="--")); ax.text(2.0, .5, "brush", color=RED, fontsize=9, ha="center", va="top")
ax = mini(fig, [.70, .30, .24, .12]); ax.axis("off")
H = A.sort_values("snow").tail(5)
for r, i in enumerate(H.index):
    for c, k in enumerate(["a15", "cx", "snow", "pass"]):
        v = (A[k][i] - A[k].min()) / (A[k].max() - A[k].min())
        ax.add_patch(Rectangle((c, -r), .95, .9, color=ORRD(.15 + .8 * v))); ax.text(c + .47, -r + .45, f"{A[k][i]:.1f}", ha="center", va="center", fontsize=8.5, color="white" if v > .6 else INK)
    ax.text(-.1, -r + .45, A.name[i], ha="right", va="center", fontsize=8.5)
[ax.text(c + .47, 1.1, t, ha="center", fontsize=8) for c, t in enumerate(["late 15+", "cancel", "snowball", "passed on"])]
ax.set_xlim(-1.6, 4); ax.set_ylim(-4.2, 1.5)
bullets(bg, .675, .255, ["all six measures in one view", "crossings = rank changes", "brush axes to filter (AND)", "table gives exact values"], good=True)
fig.savefig(OUT / "task1_airlines.png", facecolor=fig.get_facecolor()); plt.close(fig)

# ---------------------------------------------------------------- Task 2
fig, bg = frame("TASK 2  DESIGN SPACE: DOES ONE LATE FLIGHT SPOIL THE DAY?",
                "6.98 M departures linked to their aircraft's day · 5.1 M same-aircraft connections",
                "Justification: the build-up differs between groups, so the view must compare many groups on the same axes (multi-dimensional).")
panel(bg, .03, .29, "REJECTED A", "Sankey of aircraft flights\n(1st → 2nd → 3rd …)")
ax = mini(fig, [.06, .43, .24, .30]); ax.axis("off"); rng = np.random.default_rng(3)
for s in range(4):
    for j in range(8):
        y0, y1 = rng.uniform(0, 1), rng.uniform(0, 1); xs = np.linspace(s, s + 1, 20)
        ax.plot(xs, y0 + (y1 - y0) * (3 * ((xs - s) ** 2) - 2 * ((xs - s) ** 3)), color=GREY, lw=rng.uniform(1, 5), alpha=.5)
    ax.add_patch(Rectangle((s - .05, 0), .1, 1, color="#888"))
ax.text(2, -.12, "flight 1   2   3   4 …", ha="center", fontsize=10)
bullets(bg, .045, .33, ["unreadable after 3–4 flights", "branching hides the trend", "cannot compare airlines or", "  months in the same chart"])
panel(bg, .345, .29, "REJECTED B (our v1–v6 prototype)", "One line + diverging heatmap\n(minutes gained / lost)")
ax = mini(fig, [.38, .55, .24, .17])
l = legs.groupby("L")[["n", "d15"]].sum(); ax.plot(l.index, 100 * l.d15 / l.n, color=INK, lw=2, marker="o", ms=4)
ax.set_xticks(range(1, 9)); ax.set_ylabel("% late", fontsize=9); ax.set_title("only one split at a time", fontsize=10, loc="left")
ax = mini(fig, [.40, .33, .20, .15]); M = np.array([[-20, -5, 5, 15], [-10, 0, 10, 25], [5, 15, 30, 45]])
ax.imshow(M, cmap="RdBu_r", vmin=-45, vmax=45); ax.set_xticks([]); ax.set_yticks([]); ax.set_title("below / above 0: where is 'high'?", fontsize=10, loc="left")
bullets(bg, .36, .26, ["one dimension per chart", "diverging colours hide the", "  absolute level (instructor note)"])
panel(bg, .66, .31, "SELECTED DESIGN", "Spaghetti chart (one line per airline, airport,\nmonth, weekday …) + two 0–100 % heatmaps", selected=True)
ax = mini(fig, [.69, .52, .26, .18]); cl = legs.groupby(["ci", "L"])[["n", "d15"]].sum()
for i in sorted(legs.ci.unique()):
    s = cl.loc[i]; s = s[s.n >= 300]; c = DARK2[0] if i == SW else DARK2[2] if i == NM.index("Hawaiian") else None
    ax.plot(s.index, 100 * s.d15 / s.n, color=c or GREY, lw=2.4 if c else .8)
ax.plot(l.index, 100 * l.d15 / l.n, color=INK, lw=1.8, ls="--"); ax.text(8.1, 45, "Southwest", color=DARK2[0], fontsize=9.5); ax.text(8.1, 15, "Hawaiian", color=DARK2[2], fontsize=9.5)
ax.set_xticks(range(1, 9)); ax.set_ylabel("% late", fontsize=9); ax.set_title("muted lines, highlight a few", fontsize=10, loc="left")
c = prop.groupby(["pb", "bb"])[["n", "d15", "ins", "car"]].sum()
for j, (vals, cmap, t) in enumerate([(100 * c.d15 / c.n, ORRD, "% next dep. late"), (100 * c.car / c.ins.replace(0, np.nan), PUBU, "% delay passed on")]):
    ax = mini(fig, [.69 + j * .135, .30, .12, .16]); Mx = vals.unstack().to_numpy().astype(float).copy()
    if j: Mx[0, :] = np.nan
    ax.imshow(Mx, cmap=cmap, vmin=0, vmax=100); ax.set_xticks([]); ax.set_yticks([]); ax.set_title(t, fontsize=9.5, pad=2)
bg.text(.69, .285, "rows: incoming delay · columns: ground time · fixed 0–100 %", fontsize=10, color="#555", va="top")
bullets(bg, .675, .245, ["any dimension as lines + small", "  multiples (multi-dimensional)", "'change vs 1st flight' indexing", "two measures on one 0–100 scale"], good=True)
fig.savefig(OUT / "task2_snowball.png", facecolor=fig.get_facecolor()); plt.close(fig)

# ---------------------------------------------------------------- Task 3
fig, bg = frame("TASK 3  DESIGN SPACE: WHEN AND WHERE IS THE RISK HIGHEST?",
                "% of departures 15+ min late by hour, weekday, month, airline and airport · % cancelled per day",
                "Justification: the pattern is two-dimensional (hour × weekday, place × volume), so position and colour must share one view.")
hd = hour.groupby(["dow", "dep_hour"])[["d15", "dn"]].sum(); hd = (100 * hd.d15 / hd.dn).unstack()
panel(bg, .03, .29, "REJECTED A", "Radial clock + multi-line chart\n(one line per weekday)")
ax = fig.add_axes([.08, .52, .19, .21], projection="polar"); th = np.linspace(0, 2 * np.pi, 24, endpoint=False)
for d in range(1, 8): ax.plot(np.append(th, th[0]), np.append(hd.loc[d].fillna(0), hd.loc[d].fillna(0).iloc[0]), color=GREY, lw=.9)
ax.set_xticks([]); ax.set_yticks([]); ax.set_theta_zero_location("N"); ax.set_theta_direction(-1)
ax = mini(fig, [.065, .32, .23, .15])
for d in range(1, 8): ax.plot(hd.columns, hd.loc[d], color=GREY, lw=.9)
ax.set_xlabel("hour", fontsize=9); ax.set_title("7 tangled lines", fontsize=10, loc="left")
bullets(bg, .045, .255, ["angles compared less accurately", "night hours get the same area", "hard to find one hour × day cell"])
panel(bg, .345, .29, "REJECTED B", "Choropleth by state\n+ daily line chart")
ax = mini(fig, [.365, .52, .25, .2]); ax.axis("off")
for k in range(18):
    x, y = (k % 6) * .16, (k // 6) * .3; ax.add_patch(Rectangle((x, y), .15, .28, color=ORRD(rng.uniform(.2, .8)), ec="white"))
ax.text(.47, -.1, "states ≠ airports", ha="center", fontsize=10)
ax = mini(fig, [.37, .32, .24, .14]); dd = daily.groupby("doy")[["f", "cx"]].sum()
ax.plot(dd.index, 100 * dd.cx / dd.f, color=GREY, lw=.8); ax.set_title("365 points: weekday rhythm lost", fontsize=10, loc="left"); ax.set_xticks([])
bullets(bg, .36, .255, ["a state averages its airports", "large states dominate visually", "daily line hides weekly pattern"])
panel(bg, .66, .31, "SELECTED DESIGN", "Hour × row heatmap + symbol map\n+ calendar heatmap", selected=True)
ax = mini(fig, [.685, .56, .27, .16]); ax.imshow(hd.loc[:, 5:23].to_numpy(), cmap=ORRD, aspect="auto", vmin=0, vmax=36)
ax.set_yticks(range(7)); ax.set_yticklabels(["M", "T", "W", "T", "F", "S", "S"], fontsize=8); ax.set_xticks([0, 5, 10, 15]); ax.set_xticklabels([5, 10, 15, 20], fontsize=8)
ax.add_patch(Rectangle((14.5, 3.5), 1, 1, fill=False, ec=INK, lw=2)); ax.text(15.8, 4.3, "Fri 20:00\n35.1 %", fontsize=9)
ax = mini(fig, [.685, .36, .13, .14]); ax.axis("off"); ap = cube[cube.oi < 40].groupby("oi")[["d15", "dn", "f"]].sum()
for o, r in ap.iterrows():
    la, lo = META["coords"][META["origins"][o]]
    if lo < -130: continue
    ax.add_patch(Circle((lo, la), np.sqrt(r.f) / 160, color=ORRD(min(1, (100 * r.d15 / r.dn - 12) / 18)), alpha=.9))
ax.set_xlim(-125, -68); ax.set_ylim(24, 50); ax.set_aspect("equal"); ax.set_title("size = flights", fontsize=9.5, pad=1)
ax = mini(fig, [.83, .36, .13, .14]); ax.axis("off")
for k, r in dd.iterrows():
    dt = pd.Timestamp("2024-01-01") + pd.Timedelta(days=int(k) - 1); wk = (dt.dayofyear + pd.Timestamp("2024-01-01").dayofweek - 1) // 7
    ax.add_patch(Rectangle((wk, -dt.dayofweek), .9, .9, color=plt.get_cmap("Reds")(min(1, r.cx / r.f * 100 / 16.5))))
ax.set_xlim(0, 53); ax.set_ylim(-7, 1); ax.set_title("calendar (19 July)", fontsize=9.5, pad=1)
bullets(bg, .675, .255, ["cells + marginal bars: hour effect", "  visible before reading cells", "map like the Red Alert example", "calendar keeps the weekly rhythm"], good=True)
fig.savefig(OUT / "task3_when_where.png", facecolor=fig.get_facecolor()); plt.close(fig)

# ---------------------------------------------------------------- Task 4
fig, bg = frame("TASK 4  DESIGN SPACE: WHEN SHOULD I FLY OUT AND BACK?",
                "Example: from ATL around Tue 20 Aug 2024, flexible by 3 days · departures by day and hour · load = scheduled departures",
                "Justification: the choice is a day AND an hour, so both must be visible together, with the day's place in its month.")
A0 = META["origins"].index("ATL"); hh = hour[(hour.oi == A0) & hour.doy.between(230, 236)].groupby(["doy", "dep_hour"])[["f", "dn", "d15"]].sum().reset_index()
hh["v"] = np.where(hh.dn >= 15, 100 * hh.d15 / hh.dn.clip(lower=1), np.nan)
panel(bg, .03, .29, "REJECTED A", "One line per day\n(% late by hour)")
ax = mini(fig, [.065, .45, .23, .26])
for k, gdf in hh.groupby("doy"): ax.plot(gdf.dep_hour, gdf.v, color=INK if k == 233 else GREY, lw=2 if k == 233 else .9)
ax.set_xlim(5, 23); ax.set_xlabel("hour", fontsize=9); ax.set_ylabel("% late", fontsize=9); ax.set_title("7 days = 7 tangled lines", fontsize=10, loc="left")
bullets(bg, .045, .33, ["lines cross and hide each other", "load (busy hours) needs", "  a second axis", "no sense of the month"])
panel(bg, .345, .29, "REJECTED B", "One recommendation\n(a single best time)")
bg.text(.49, .60, "Best time:\nTue 20 Aug, 07:00", fontsize=22, ha="center", va="center", color=INK)
bg.text(.49, .50, "2 % late", fontsize=15, ha="center", color="#555")
bullets(bg, .36, .33, ["hides the day before / after", "no trade-off between a better", "  day and a better hour", "a black box the user must trust"])
panel(bg, .66, .31, "SELECTED DESIGN", "Month calendar + day × hour grid\n(per airport, outbound and return)", selected=True)
ax = mini(fig, [.675, .43, .09, .28]); ax.axis("off")
dd = day[(day.oi == A0)].groupby("doy")[["dn", "d15"]].sum(); fd = 214
for k in range(214, 245):
    dt = DATES[k - 1]; wk = (k - fd + 3) // 7; r = dn = dd.loc[k]; v = 100 * r.d15 / r.dn
    ax.add_patch(Rectangle((dt.dayofweek, -wk), .9, .9, color=OR4[0 if v < 10 else 1 if v < 20 else 2 if v < 30 else 3], ec=RED if k == 233 else "none", lw=1.6))
ax.set_xlim(0, 7); ax.set_ylim(-5, 1); ax.set_title("Aug", fontsize=10, pad=1)
ax = mini(fig, [.775, .43, .18, .28]); ax.axis("off")
for _, r in hh.iterrows():
    if r.dep_hour < 5: continue
    c = "#eeeeee" if np.isnan(r.v) else OR4[0 if r.v < 10 else 1 if r.v < 20 else 2 if r.v < 30 else 3]
    ax.add_patch(Rectangle((r.dep_hour, -(r.doy - 230)), .9, .85, color=c, ec=RED if r.doy == 233 else "none", lw=.6))
ax.text(7.45, -(233 - 230) + .2, "★", fontsize=9, ha="center")
ax.set_xlim(5, 24); ax.set_ylim(-6.2, 1); ax.set_title("17–23 Aug × hour", fontsize=10, pad=1)
bullets(bg, .675, .33, ["day AND hour in one view", "your date outlined, ★ = best", "calendar shows the month", "grades + load in a tooltip"], good=True)
fig.savefig(OUT / "task4_trip.png", facecolor=fig.get_facecolor()); plt.close(fig)
print("done")
