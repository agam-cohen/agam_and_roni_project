# Flight Delay Explorer

An interactive visual analytics tool for all **7,079,061 US domestic flights of 2024**.
It answers four questions for travellers who plan a trip. The user sets travel dates with a flexibility of ± days (optionally airlines and an origin airport); every question opens with an answer computed for that selection, and every colour is a named grade ("Almost never late" … "Very often late"):

1. **Which airline is really reliable?** Parallel coordinates of 15 airlines on six reliability measures, linked to a sortable heat table.
2. **Does one late flight spoil the aircraft's day?** A multi-dimensional spaghetti chart (one line per airline, airport, month, weekday or first-flight delay, with small multiples) and two 0–100 % heatmaps of delay propagation.
3. **When and where is the risk highest?** An hour heatmap, an airport map and a 2024 calendar with a per-day airline comparison.
4. **When should I fly out and back?** A round-trip planner: month calendars and day × hour grids of load and late departures at the origin around the outbound date and at the destination around the return date.

All filters (airline, origin airport, date window) apply to every view. The view state is kept in the address, so **Copy link** reproduces exactly what you see.

**Live site:** https://agam-cohen.github.io/agam_and_roni_project/
**10× scalability test:** https://agam-cohen.github.io/agam_and_roni_project/?scale=10

Visual Analytics: Designing Interactive Visual Systems (237.1.4962), Ben-Gurion University · Agam Cohen and Roni London.

## Data

* U.S. Department of Transportation, Bureau of Transportation Statistics, *Reporting Carrier On-Time Performance (1987–present)*, January–December 2024 (12 monthly zip files, "Prezipped File" option): https://www.transtats.bts.gov/DL_SelectFields.aspx?gnoyr_VQ=FGJ
* US states outline: `us-atlas` (states-albers-10m), derived from the US Census Bureau.

The site reads only compact, additive tables in `data/` (8 MB): counts and sums per day, never averages, so every date window and filter combination is an exact re-aggregation in the browser. Tables are sorted by day and `meta.json` stores where each day starts, so a window is one slice.

| File | Rows | Dimensions |
|---|---|---|
| `day.bin` | 152,748 | day of year × airline × origin (top 40 + other) |
| `hour.bin` | 1,482,544 | day × airline × origin × scheduled departure hour |
| `legs.bin` | 1,004,930 | day × airline × origin × aircraft's n-th flight of the day × first-flight delay |
| `prop.bin` | 812,999 | day × airline × origin × previous-arrival-delay bin × ground-time bin |

## Reproduce

```bash
pip install pandas numpy
# 1. put the 12 BTS zip files in data/raw/
python pipeline/build_data.py data/raw        # -> data/work/flights_2024.pkl (cleaned flights)
python pipeline/build_tables.py               # -> data/*.bin + data/meta.json
python scripts/report_numbers.py              # -> docs/report-numbers.md (every number in the report)
# 2. run the site locally
python -m http.server 8000                    # open http://localhost:8000
```

Report figures: `node tools/capture.js http://localhost:8000/` (Puppeteer) then `python tools/annotate.py`.
Render-time benchmark at 1× and 10×: `node tools/bench.js http://localhost:8000/` (results in `docs/benchmark-10x.txt`).

## Layout

```
index.html, app.js      the website (D3 v7, no build step)
data/                   aggregate tables read by the site
pipeline/               cleaning (build_data.py) and table building (build_tables.py)
scripts/                report_numbers.py, distribution_figure.py, design_sketches.py
tools/                  figure capture, annotation and benchmark
docs/                   report (PDF), figures, report numbers, benchmark
```
