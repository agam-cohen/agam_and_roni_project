---
title: "Flight Delays: When, From Where, and Which Airline Is the Most Reliable?"
subtitle: "Visual Analytics Final Project · Course 237.1.4962"
---

|   |   |
|---|---|
| **To** | Peter Bak, PhD, adj. assoc. Professor |
| **Course** | 237.1.4962 |
| **Submitted by** | Agam Cohen 215344748 · Roni London 215579749 |
| **Interactive website** | [agam-cohen.github.io/agam_and_roni_project](https://agam-cohen.github.io/agam_and_roni_project/) |
| **Code and data** | [github.com/agam-cohen/agam_and_roni_project](https://github.com/agam-cohen/agam_and_roni_project) (tag `final-submission`) |

### Data sources

- U.S. Department of Transportation, Bureau of Transportation Statistics (BTS), Reporting Carrier On-Time Performance, January to December 2024. It includes every domestic US flight and the aircraft's tail number.
- US states outline for the map: us-atlas (states-albers-10m), derived from the US Census Bureau.
- First prototype: Flight Delay Dataset 2024 from Kaggle (8,837 flights). An intermediate version also used hourly ASOS weather from the Iowa Environmental Mesonet. Both were replaced (see "Reflection and changes").

**Tools and acknowledgements:** Python (pandas, numpy, matplotlib) for preparation and report figures; D3.js v7 and topojson for the website; ColorBrewer palettes (Cynthia Brewer); Patrick Hand font (Google Fonts, OFL) for the design sketches; GitHub Pages for hosting; Puppeteer for reproducible screenshots. AI tools: Gemini, ChatGPT and Claude (details in the appendix).

# Goal

The goal of this project is an interactive visual tool that lets a traveller understand the meaning of the results easily and reach a conclusion with as little work as possible: when to fly, from which airport and with which airline, so that the risk of a delay is low. The tool brings out patterns in several dimensions at once: each airline's profile across six reliability measures, how a delay on one flight of an aircraft carries over to its next flights on the same day (the "snowball effect"), in which hours, airports and days the risk is highest, and, for a concrete round trip, which day and hour to choose.

The website tells this as one story in four steps. A "How to use" strip explains the steps. The user first sets **travel dates with a flexibility of ± days** (plus, optionally, airlines and an origin airport) in the bar at the top. Each question then opens with an **answer box computed for that selection**, followed by the charts that show why. All colours are **named grades** (for example "Almost never late" to "Very often late") instead of a continuous scale. The last tab applies everything to a **round trip**: the load and the late departures at the origin airport around the outbound date and at the destination airport around the return date.

![The website: question tabs, the date window with flexibility, the "How to use" steps and the answer box of question 1](img/report/01_overview.png)

# Analysis and Design

## WHAT

We chose the domain of commercial aviation and on-time performance. In our first draft we used a sample file from Kaggle with 8,837 flights. That file had no aircraft tail number, so we could not follow one aircraft through the day and test the snowball effect directly. For this reason we moved to the official source: **all 7,079,061 domestic US flights of 2024** from BTS.

Each record is one scheduled flight (operated, cancelled or diverted). After cleaning we kept **7,079,061 rows × 35 columns**, covering 15 airlines and 348 origin airports.

### Variable types and their spatial and time features

- **Temporal:** date (day of the year), month and day of the week (derived from the date), scheduled departure hour (local time at the origin).
- **Categorical and spatial:** airline, origin airport and destination airport (with coordinates for the 40 busiest origin airports), cancellation flag.
- **Quantitative:** departure and arrival delay in minutes, scheduled ground time between two flights of the same aircraft.
- **Identifier:** the tail number, which links the flights of the same aircraft.

### Data preparation and missing values (`pipeline/build_data.py`)

- We merged 12 monthly files and checked for duplicates (date, airline, flight number, origin, time): none.
- **Cancelled flights (96,315, or 1.36%) and diverted flights (17,499) were neither deleted nor given a delay of 0.** Their delay fields stay missing and they are counted separately in the cancellation rate, so a cancellation never "improves" an average.
- 20,152 flights (0.3%) have no tail number. All of them are cancelled flights, so no operated flight was lost from the aircraft analysis. The snowball views use the **6,982,746 operated departures**.
- **Linking aircraft:** for each tail number and date we sorted the flights by scheduled departure and computed the aircraft's flight number of the day, the arrival delay of its previous flight and the planned ground time in between. A connection is valid only when the previous destination is the next origin and the ground time is positive. The propagation heatmaps use the **5,104,094** valid connections in which both the previous arrival delay and the next departure delay are known.

### Derived measures and aggregation (`pipeline/build_tables.py`)

- **Late** = 15 minutes or more (the BTS standard), for departures and arrivals; we also use **60+ minutes late** and the **cancellation rate**.
- **Left late after a late incoming plane** = share of departures 15+ minutes late when the same aircraft's previous flight landed 15+ minutes late.
- **Share of the incoming delay passed on** = minutes of delay carried into the next departure (the smaller of the incoming delay and the departure delay) ÷ incoming late minutes. 100% means the whole delay rolled on; 0% means the ground time absorbed it.
- **Grades:** every rate is also mapped to one of four named grades with fixed limits, so the same words mean the same thing in every view (table below). The limits are round numbers a traveller can read as "1 in N flights", not quantiles of our data, so a grade does not change meaning when the filters change.

| Measure | Best grade | 2nd | 3rd | Worst grade |
|---|---|---|---|---|
| % late 15+ min (departures or arrivals) | Almost never late (< 10%) | Sometimes late (10–20%) | Often late (20–30%) | Very often late (≥ 30%) |
| % arrivals 60+ min late | Rarely 1 h+ late (< 3%) | Sometimes (3–6%) | Often (6–10%) | Very often (≥ 10%) |
| % cancelled | Almost never cancelled (< 1%) | Sometimes (1–2%) | Often (2–4%) | Very often (≥ 4%) |
| Mean arrival delay | Almost no delay (< 5 min) | Small (5–10) | Noticeable (10–15) | Long (≥ 15 min) |
| Late after a late incoming plane / delay passed on | Usually recovers (< 25%) | Sometimes (25–50%) | Often (50–75%) | Almost always (≥ 75%) |

- The website never stores averages. It stores **counts and sums per day** in four additive tables, so any date window and filter combination is an exact re-aggregation in the browser. Every table is sorted by day and `meta.json` stores where each day starts, so a date window is read as one contiguous slice:

| Table | Rows | Dimensions |
|---|---|---|
| day | 152,748 | day of the year × airline × origin (top 40 + other) |
| hour | 1,482,544 | day × airline × origin × scheduled departure hour |
| legs | 1,004,930 | day × airline × origin × aircraft's n-th flight × first-flight delay |
| prop | 812,999 | day × airline × origin × previous-arrival delay × ground time |

In total 3,453,221 rows and 8 MB of compressed binary files. The tables are rebuilt from the cleaned flights by `pipeline/build_tables.py`, and `scripts/report_numbers.py` reproduces every number of the previous version exactly from them.

### Checks, distributions and limits

- Departure delay is strongly skewed to the right: the median is **−2 minutes** (most flights leave early), the mean is **12.6 minutes**, the 90th percentile is 44 minutes, the 99th percentile is 216 minutes, and 1.5% of flights leave 3 hours late or more. The mean alone is misleading, so the tool uses threshold shares throughout and shows the mean only as one axis among six.
![Distribution of departure delays in 2024: the median is below zero and a long tail continues to more than 3 hours](img/report/00_distribution.png)

- A script (`scripts/report_numbers.py`) recomputes every number in this report from the website's own data files; the output is in `docs/report-numbers.md`. Its totals match the source files (7,079,061 flights, 20.6% of departures late, 1.36% cancelled).
- Every view states its population and n, and cells with too few flights (heatmap: fewer than 100, propagation: fewer than 50, calendar: fewer than 5) are drawn grey instead of being coloured.
- **Limits:** one year only, so the date window shows what happened on the **same calendar dates in 2024**; it is a reference, not a forecast. Ground time is the planned time, not the actual one. A delay also depends on the airport and on traffic, not only on the airline. US data only, so we cannot test flights in Europe or the effect of a security situation. The map and the round-trip planner cover only the 40 busiest origin airports (73% of all flights; all others are grouped as "Other airports"). A single day and hour at one airport can have few flights, so the planner greys out hours with fewer than 15 departures and ranks hours by a cautious estimate (see Finding 4).

### Scalability test (10 times the data)

- **Method:** the website does not read single flights but the aggregate tables. Opening the site with `?scale=10` loads every table ten times (synthetic replicas; every row is repeated in place, so the day order is kept) before any view is drawn: **3,453,221 rows become 34,532,210**, standing for 70.8 million flights. Every count becomes ten times larger and every rate stays exactly the same, so the test isolates volume. A yellow banner marks the mode, and the footer shows the rows in memory and the render time of the current view.
- **Result** (`tools/bench.js`, headless Chrome, median of 5 renders, `docs/benchmark-10x.txt`):

| | 1× | 10× |
|---|---|---|
| Rows in memory | 3,453,221 | 34,532,210 |
| View 1 (airlines), whole year | 21 ms | 67 ms |
| View 2 (snowball), whole year | 65 ms | 463 ms |
| View 3 (when and where), whole year | 65 ms | 359 ms |
| View 4 (round trip) | 25 ms | 33 ms |
| Views 1 / 2 with a two-week window | 7 / 13 ms | 10 / 37 ms |
| JavaScript memory | 47 MB | 413 MB |

The whole year is the worst case, because every row is read. At 10× the slowest view (the snowball chart over the whole year) takes about half a second per change, which is noticeable but still usable; with a travel window of two weeks every view updates in under 40 ms, because only those days are read. The charts and grades look the same, because they show rates. **Readability** does not change with volume; **interaction** stays fluid for windows and becomes slower only for whole-year views of the snowball tab.

- **What we did not test:** the cleaning pipeline was not run on 70.8 million raw rows (the clean table alone takes about 2 GB in memory at 1×), and replicas add no variety (more routes, airlines or years). A design that sent single flights to the browser would not scale; the early aggregation is what makes it work.

![10× test mode: the banner marks the mode; every answer and grade is the same as at 1×](img/report/13_scale_10x.png)

# Task Abstraction

## WHY

Our target users are private and business travellers who are planning a flight. They want to choose an airline, an origin airport and a time with a low risk of disruption, and they want to know whether one delay will ruin the rest of their trip.

### Main questions and analytic tasks

| Domain question | Abstract task (action → target) | Why a visualization is needed |
|---|---|---|
| 1. Which airline is really reliable, and which only looks reliable? | **Compare** multivariate profiles, **identify** outliers and rank changes, **filter** by several conditions | Six measures for 15 airlines: a table hides which airlines change rank between measures; the crossings show it at once. |
| 2. Does one late flight make the rest of the aircraft's day late? | **Discover** the trend along an aircraft's flight sequence and **compare** it across groups (airline, airport, month, weekday, first-flight delay) | The effect is a shape (rise, flatten, recover) that differs between groups; it is only visible when many groups are drawn on the same axes. |
| 3. When and where is the risk highest, and which days were unusual? | **Locate** extremes in hour × day, hour × airline and on the map; **identify** outliers in time | The pattern is two-dimensional (hour and weekday, airport and volume); single numbers or bar charts would hide where the high values sit. |
| 4. On which day and at what hour should I fly out and back? | **Lookup** and **compare** load and risk by day × hour at the origin around the outbound date and at the destination around the return date; **locate** the best slot | The answer depends on two airports, two dates, the flexibility and the hour together; a table of 2 × 7 days × 19 hours would hide the pattern that a grid shows at once. |

# Design Space Exploration

## HOW

### Comparing design options for the main tasks

- **Airline reliability.** Earlier versions used a multi-dimensional scatter plot (two chosen measures, size = flights) with a slope chart for two rankings. It answered "which measure ranks an airline differently" only two measures at a time. We compared it with a metrics table, small-multiple bar charts and **parallel coordinates**, and chose parallel coordinates with a linked **report card** (a heat table with grades). Parallel coordinates show all six measures in one view (expressiveness: one line = one airline, every axis keeps its own unit), and crossing lines reveal rank changes directly (effectiveness: position is the most accurate channel). Two choices make it readable: an **"Up = better"** orientation (every measure is "lower is better", so each axis has its low end at the top and a reliable airline stays high) and **grade bands** behind every axis, so the user sees the absolute level (for example "Very often late") and not only the rank. The report card gives the exact values that parallel coordinates do not, plus an overall grade.

![Design sketch for task 1: two rejected options and the selected parallel coordinates with a heat table (drawn from the real values)](img/sketches/task1_airlines.png)

![Earlier prototype: reliability scatter plot with a slope chart, two measures at a time](img/prototype/04_reliability_scatter.png)

- **The snowball effect.** Earlier versions showed one line by the aircraft's flight number, split only by the first flight's delay, with a diverging heatmap of minutes passed on. Following the instructor's feedback, the view is now **multi-dimensional**: a **spaghetti chart** where the user chooses what one line stands for (airline, origin airport, month, weekday or first-flight delay) and can split it into **small multiples** (by first-flight delay or season). All lines are muted grey and the user highlights the ones of interest, the hybrid recommended in the time-visualization lecture. A **"Change vs 1st flight"** option indexes every line to zero, so the user compares how much the delay grows rather than where each group starts. We rejected a Sankey diagram (unreadable after four flights) and a scatter plot of 5.1 million connections (too dense).
- **Propagation heatmaps.** The earlier heatmap used a diverging scale around zero (minutes gained or lost). Following the instructor's feedback, it is now **two heatmaps with measures between 0 and 100%** on a fixed scale: "% of next departures 15+ minutes late" and "% of the incoming delay passed on". A fixed 0–100 scale shows where values are high in absolute terms, not only relative to their neighbours.

![Design sketch for task 2: Sankey and the earlier single line with a diverging heatmap rejected; spaghetti chart with two 0–100 % heatmaps selected](img/sketches/task2_snowball.png)

![Earlier prototype: diverging propagation heatmap (replaced by two 0–100 % measures)](img/prototype/02_propagation_heatmap.png)

- **Round trip (question 4).** Following the instructor's suggestion, we use **calendar views**: for each airport a **month calendar** (day cells in weeks, coloured by the day's grade, with a thin bar for the day's load) next to a **day × hour grid** for the days in the flexibility window (cell colour = grade of late departures, thin bar inside = number of scheduled departures, ★ = the three best hours, whole-day grade at the right). We compared it with one line chart per day (seven overlapping lines per airport) and with a single "best time" number (no way to see the trade-off with the day before or after), and rejected both. The answer box compares your date with the day before, the day after and a week later.

![Design sketch for task 4: one line per day and a single recommendation rejected; month calendar with a day × hour grid selected](img/sketches/task4_trip.png)
- **Time and place.** For time patterns we compared a multi-series line chart (seven tangled lines) and a radial clock (angles are compared less accurately) with a **heatmap** of departure hour × a row the user chooses (weekday, month, airline or airport), with marginal bars for the row and hour totals. For place we chose a **symbol map** (circle area = flights, colour = risk), as in the Red Alert example from the lecture, over a choropleth, because states are not a meaningful unit for airports. For unusual days we chose a **calendar heatmap**, which aligns weekdays and weeks, over a daily line chart.

![Design sketch for task 3: radial clock, tangled lines, choropleth and daily line rejected; hour heatmap, symbol map and calendar selected](img/sketches/task3_when_where.png)

### Implementation: marks, channels and interaction

- **Marks and channels:** lines (airlines, groups), rectangles (heatmap and calendar cells), circles (airports). Position for quantitative values, lightness for risk, area for volume, hue only for highlighted items.
- **Grades instead of a continuous scale (instructor feedback):** every colour is one of four ColorBrewer **OrRd** classes (PuBu for the second propagation measure), each with a name and its range ("Sometimes late, 1 in 10 to 1 in 5"). The legends are rows of labelled chips, the same in every view, and "Not enough flights" has its own hatched chip. In the parallel coordinates every axis carries the four grade bands behind the lines; in the spaghetti chart the bands sit behind the lines; tooltips and answer boxes repeat the grade name next to the exact value. Fixed limits keep a grade's meaning stable across filters, at the cost of hiding small differences inside one grade; the exact number is always one hover away. **Dark2** marks highlighted lines, which also carry direct labels. The OrRd classes rise in lightness, so they remain distinguishable with colour-vision deficiencies.
- **Date window with flexibility (instructor feedback):** instead of ticking months and weekdays, the user picks a **from–to date range** and a **flexibility** (exact, ± 1 day, ± 3 days, ± 1 week), or a quick pick (summer holidays, Thanksgiving week, Christmas, …). The window is widened by the flexibility on both sides and outlined in the year calendar.
- **Less work for the user (instructor feedback):** a **"How to use" strip** gives the four steps, every view has two or three numbered "look for" steps, and each question opens with an **answer box** computed from the current selection (for example "Fly early: the safest departure hour is 06:00 (7.7%)"). The answer is not a fixed insight text: it is recomputed when the dates or filters change, and the charts below it let the user check it.
- **Layout:** the filters sit in a **bar at the top of the page** (instructor feedback on version 6), and each chart's own controls sit in a toolbar directly above it. The tabs follow the order of the questions, so the story runs from "which airline" to "when exactly should I fly".
- **Interaction:** global filters; hover tooltips with n on every mark; click to highlight airlines or groups (a highlighted airline stays highlighted between views 1 and 2); brushing on the parallel-coordinate axes (combined with AND); dragging an axis title to reorder axes; clicking an airport on the map to filter every view to it; clicking a calendar day to compare the airlines on that day (and to use it as the date window); sorting the report card by any column; in the round-trip tab, choosing airports, dates and flexibility, and clicking a day in the month calendar to move the date.
- **Reproducible state:** every setting is stored in the address. **Copy link** reproduces the exact view and **Reset** returns to the default. Each exploration path below gives the steps to reach the view.
- **Labels and reading aids:** each chart has a question as its title, a line with the population, n and active filters, a "How to read" line and definitions at the bottom. Line labels are placed at the right end with leader lines and pushed apart so they never overlap.

### Reflection and changes after testing and feedback

- **Moving from Kaggle to BTS:** in the original sample the day-level test was inconclusive (morning–evening correlation ρ = 0.07, p = 0.16). Without tail numbers we could not test the hypothesis. At the aircraft level the answer flipped (see Finding 2).
- **From Streamlit to a D3 website (version 7):** the earlier Streamlit dashboard had more than a dozen charts across several tabs. Clicks on heatmaps were often lost, the side panel took a quarter of the screen, and some views (causes, weather, routes, A/B comparison) answered questions outside our three main tasks. Following the instructor's comments ("only visualizations that explain the question"), we rebuilt the tool around three questions with seven coordinated views, published as a static site.
- **Instructor feedback applied:** multi-dimensional snowball as a spaghetti chart; propagation heatmaps as two 0–100% measures instead of values above and below zero; ColorBrewer palettes; filters at the top instead of the left.
- **Definition made consistent:** "late" is now ≥ 15 minutes everywhere. The earlier version counted an incoming plane as late only above 15 minutes, which gave 74.5%; with ≥ 15 the share is 73.1%.
- **Small-cell noise:** in the first version of the hour heatmap, night hours with a few hundred flights looked as dark as the evening peak. Cells with fewer than 100 flights are now grey.
- **Second instructor feedback (version 8):** the legends were "tired" and the tool asked the user to do too much work. We replaced the continuous colour scales with four named grades and chip legends, the month and weekday chips with a date range plus flexibility, added the "How to use" steps, the answer boxes, and the round-trip tab with calendar views. To support exact dates, the tables are now kept per day instead of per month and weekday (3.5 million instead of 1.2 million rows). We removed two options that added work without serving a task: the "shared 0–100 %" axis scale of the parallel coordinates (the grade bands now show absolute levels) and the mean-delay option of the spaghetti chart.
- **Scripted test run of the planned tasks (version 8, see the appendix):** before the sessions with outside users, the observation tasks were run through the website in a headless browser, and what broke was fixed: the "best hour" of the round trip first picked a 23:00 slot with 16 flights and 0 late (now ranked by a cautious estimate, see Finding 4); with one day selected the answer box said "best Friday, worst Friday" (now hidden with fewer than three weekdays); the worst day in the answer used a different measure from the calendar (now the same).

# Results and Findings

## 1. Airline reliability: one average hides very different profiles

**Starting point and expectation:** we expected an airline with a low share of late arrivals to also be good at cancellations and at stopping delays from spreading.

**The finding: the ranking depends on the measure.** The answer box names Hawaiian as the most reliable airline over the whole year (best average grade, then Delta and Republic) and points at the hidden weakness of Southwest:

- **Southwest** is 7th of 15 on arrivals 15+ minutes late (20.6%) and has the lowest cancellation rate (0.8%), but it is **last** on both snowball measures: after a late incoming plane, **86.8%** of its next departures leave late (Republic: 58.0%), and **86.3%** of the incoming delay is passed on.
- **Republic** is best on late arrivals (14.1%) and mean delay (−1.8 minutes) but only 11th on cancellations (1.8%).
- **Alaska** is 11th on 15+ minute delays (22.1%) but 3rd on 60+ minute delays (5.3%): it is often a little late but rarely very late.
- **Frontier** is last on 15+ minute (28.7%) and 60+ minute (11.5%) delays and shares the highest cancellation rate (2.3%) with Endeavor.

![Parallel coordinates with grade bands on every axis; Southwest, Republic and Alaska highlighted](img/report/02_pc_profiles.png)

![Report card sorted by "Left late after a late incoming plane": grades as colours, exact values as numbers](img/report/03_heat_table.png)

**Exploration path**

1. Open the website (tab 1 opens by default, whole year). Read the answer box, then the chart: all six axes have the good end at the top. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/))
2. Click the Southwest line: it sits in the best band on cancellations and in the worst band on the two snowball axes. Click Republic and Alaska to compare. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22pin%22%3A%5B13%2C14%2C2%5D%7D))
3. Brush the "Cancelled" axis below 1.2%: only Southwest, Delta, Hawaiian and SkyWest remain, and their lines separate on the snowball axes. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22pin%22%3A%5B13%5D%2C%22br%22%3A%7B%22cx%22%3A%5B0.5%2C1.2%5D%7D%7D))
4. In the report card, click the column "Left late after a late incoming plane": Southwest is 15th, "Almost always passes it on". ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22sort%22%3A%22snow%22%2C%22pin%22%3A%5B13%5D%7D))
5. **Change of direction:** set the origin airport to Atlanta (ATL) and the dates to 1 May – 31 August. The answer box now names **Endeavor** (17.4% late arrivals) instead of Hawaiian, and Southwest is #1 of 13 on cancellations but #10 on stopping a delay. The whole-year ranking does not carry over to one airport and season, so a traveller should always set their own dates and airport. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22org%22%3A0%2C%22d0%22%3A122%2C%22d1%22%3A244%7D))

**Interpretation and uncertainty:** the data supports the claim that no single measure describes reliability. Southwest's pattern fits its network (many short point-to-point legs with short ground times), so a delay has little time to be absorbed. This is an explanation we did not test directly. Differences of 1–2 points in the middle of the table are not meaningful for a traveller. All values are rates over a whole year, so an airline can differ by airport and season: the airport and month filters let the user check this.

**What helped and what was hard:** crossings made rank changes visible at once, and the grade bands made "good" and "bad" readable without reading tick values. The overall grade is an unweighted average of six grades; a traveller who cares only about cancellations should sort by that column instead. With many lines close together, clicking one is hard, so the airline names at the right end and the report card rows are also clickable.

## 2. The snowball effect: delays build up, but not for every group

**Starting point and expectation:** we expected that if an aircraft's first flight is late, its next flights that day will also be late, and that the effect is similar for every airline and season.

**The finding: the expectation is confirmed overall, but the multi-dimensional view revised it.**

- **Overall:** the share of departures 15+ minutes late rises with every flight of the same aircraft: 11.7% for the 1st flight, 18.2% for the 2nd, 22.2% for the 3rd, 26.1% for the 4th, 29.1% for the 5th and 33.5% for the 7th (n = 1,713,529 first flights; 110,764 seventh flights).
- **By airline:** Southwest starts lowest (6.7% at the 1st flight) and grows the most (+29 points, to 35.7% by the 5th flight). Hawaiian shows almost no build-up (11.8% at both the 1st and the 5th flight).
- **By first-flight delay (small multiples):** when the first flight left on time, the next flights rise from 13.3% to 32.6%. When the first flight was 1–3 hours late, the share of late departures **falls** from 78.7% at the 2nd flight to 50.7% at the 6th: the schedule recovers over the day. This contradicted our expectation that a bad start keeps getting worse.
- **By month (change vs 1st flight):** in July the late share grows by 32 points by the 7th flight; in February only by 12.
- **Propagation:** after a late landing, 73.1% of next departures leave late (n = 918,760), compared with 10.7% after an on-time landing (n = 4,185,334); 70.7% of the incoming late minutes are passed on. Ground time is the brake: after a landing 15–29 minutes late, 98% of departures with less than 30 minutes on the ground leave late (99% of the delay passed on), compared with 15% with 90–119 minutes (20% passed on).

![Spaghetti chart, one line per airline: Southwest and Hawaiian highlighted](img/report/04_spaghetti_airlines.png)

![Small multiples by the first flight's delay: the late share rises after an on-time start and falls after a 1–3 h late start](img/report/05_spaghetti_first_flight.png)

![One line per month, "Change vs 1st flight": July grows the most, February the least](img/report/06_spaghetti_months.png)

![Two propagation heatmaps on a fixed 0–100 % scale](img/report/07_propagation.png)

**Exploration path**

1. Open tab 2 and read the answer box. The default chart shows one line per airline; the dashed line is all flights and climbs from the "Sometimes late" band into "Very often late". ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22snowball%22%7D))
2. Click Southwest and Hawaiian (or use their names at the right end). ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22snowball%22%2C%22pin%22%3A%5B13%2C7%5D%7D))
3. Set "Small multiples by" to "How late the first flight was". Our first reading was that late first flights simply stay late; the third panel shows the lines falling instead (a change of direction in our analysis). ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22snowball%22%2C%22facet%22%3A%22fb%22%7D))
4. Set "One line per" to "Month" and "Values" to "Change vs 1st flight"; highlight Jul and Feb. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22snowball%22%2C%22lineBy%22%3A%22month%22%2C%22vals%22%3A%22chg%22%2C%22pin2%22%3A%5B7%2C2%5D%7D))
5. **Dead end:** set "One line per" to "Origin airport": 41 lines overlap and no single airport stands out, so we left the airport question to tab 3 (map) and used the airport filter instead. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22snowball%22%2C%22lineBy%22%3A%22origin%22%7D))
6. Set the dates to the summer holidays (15 June – 31 August): the answer box shows a stronger build-up, from 14.6% at the 1st flight to 42.4% at the 7th, and Southwest grows by 37 points by the 5th flight. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22snowball%22%2C%22d0%22%3A167%2C%22d1%22%3A244%7D))
7. In the two heatmaps, hover the cell "15–29 min" × "<30": the same cell is outlined in both maps.

**Interpretation and uncertainty:** the build-up is real at the aircraft level, but part of it is a time-of-day effect: later flights also leave at busier hours. Two observations point to a genuine transfer: in the heatmaps, ground time changes the outcome for the same incoming delay, and the first flight separates the lines from the 2nd flight on. The recovery after a very late start may reflect airline actions (swapping aircraft, cancelling a later leg) that the data does not show, and the later legs of such days have smaller n (hollow points mark fewer than 300 departures). We did not separate the hour effect statistically, so the size of the transfer is an upper estimate.

**What helped and what was hard:** muted lines with a few highlighted ones kept 15 lines readable. Small multiples revealed the recovery, which was invisible in one combined chart. With 40 airport lines the chart becomes cluttered; filtering to a few airports or highlighting is needed there.

## 3. When and where: evening hours and a few airports carry the risk

**Starting point and expectation:** we expected Friday and the summer to be worst and the largest hubs to be the riskiest airports.

**The finding**

- **Hour:** 7.7% of departures at 06:00 leave 15+ minutes late, compared with 32.1% at 20:00. The worst cell is **Friday 20:00 with 35.1%** (n = 49,097).
- **Weekday** matters much less than the hour: Tuesday 17.7% to Friday 23.0%.
- **Month:** July is the worst (29.5%), October the best (13.6%). January has the most cancellations (3.7%).
- **Airline × hour:** Southwest goes from 4.7% at 06:00 to 45.1% at 22:00, the steepest rise of all airlines, which matches its snowball profile in Finding 2.
- **Airport:** among the 40 busiest airports, Honolulu (HNL) is the best (13.7%) and Baltimore (BWI) the worst (28.6%). Dallas/Fort Worth (DFW) combines high risk (27.5%) with high volume (313,582 flights). Size alone does not predict risk: Atlanta (ATL), the busiest, is at 19.7%.

![Hour × weekday heatmap: risk follows the hour of the day more than the weekday](img/report/08_hour_day.png)

![Hour × airline heatmap: Southwest has the steepest rise through the day](img/report/09_hour_airline.png)

![Symbol map of the 40 busiest airports: circle area = flights, colour = % of departures 15+ min late](img/report/10_map.png)

![Summer window (15 June – 31 August): the evening is "Very often late" on every weekday](img/report/16_summer_when.png)

**Exploration path**

1. Open tab 3 and read the answer box ("Fly early: the safest departure hour is 06:00"). The heatmap shows hour × weekday; hover Friday 20:00. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22when%22%7D))
2. Change "Rows" to "Airline": rows are sorted from best to worst; the Southwest row turns from pale to red from left to right. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22when%22%2C%22rows%22%3A%22carrier%22%7D))
3. On the map, click BWI: every view now shows flights from BWI only; at BWI the riskiest hour is 22:00 with 56.0% late. Click it again to clear the filter. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22when%22%2C%22org%22%3A23%7D))
4. **Dead end:** we expected the largest hubs to be the worst, so we first looked at Atlanta (ATL), the busiest airport: at 19.7% it is close to the national average (20.6%). Volume does not explain risk, so we compared colour, not circle size, on the map.
5. Pick "Summer holidays" in the date bar: at 20:00 the share rises to 42.9% and BWI to 39.7%, so the evening peak holds and is stronger in summer. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22when%22%2C%22d0%22%3A167%2C%22d1%22%3A244%7D))

**Interpretation and uncertainty:** the hour effect is consistent with Finding 2 (aircraft flying their 4th or 5th leg in the evening). Airport differences also reflect weather, airspace congestion and the airlines that dominate each airport, which this view does not separate. Night hours (00:00–04:00) have few flights and are greyed out where n < 100.

**What helped and what was hard:** the marginal bars made the hour effect visible before reading individual cells. With a continuous 0–100 % scale almost all cells looked pale, because most rates are between 5% and 35%; with a "fit to data" scale the colours changed meaning with every filter. The four grades with fixed limits solved both: the evening turns red on every filter, and the colour always means the same range. The price is that two hours in the same grade look equal; the tooltip gives the exact value.

## 4. Planning a round trip: the date you pick matters less than the hour

**Starting point and expectation:** we took the instructor's example, a trip from Atlanta (ATL) around 20 August back from Los Angeles (LAX) around 15 September, flexible by ± 3 days. We expected the day of the week to decide the risk, and the busiest hour to be the worst one.

**The finding**

- **Outbound from ATL:** the whole day of Tuesday 20 August was "Sometimes late" (12% of departures 15+ min late), the day before "Often late" (21%), the day after 11% and a week later 7%. But the hour matters more than the day: on 20 August the 07:00 hour had 2% late (46 departures), while the evening hours of several days in the window were "Very often late".
- **The busiest hour is not the worst:** at ATL on 20 August the most departures were scheduled at 09:00 (75), which was not among the late hours; the late hours were in the evening.
- **Return from LAX:** 15 September was "Sometimes late" (19%), the day before "Almost never late" (7%). The best slot in the window was Saturday 14 September at 09:00 (49 departures, none 15+ min late); on 15 September itself 06:00 was best.
- **Christmas example:** from New York LaGuardia (LGA) around 20 December (± 1 week), 20 December was "Very often late" (38%) and 21 December 59%, but 19 December only 17%: one day earlier changes the grade by two steps.

![Round-trip planner, outbound from ATL: month calendar and day × hour grid for 17–23 August; ★ marks the three best hours](img/report/14_trip.png)

![Answer box of the round trip: best slot, your date and the day before, after and a week later](img/report/15_trip_answer.png)

**Exploration path**

1. Open tab 4: it opens with the example trip (ATL → LAX, 20 August and 15 September, ± 3 days). Read the answer box. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22trip%22%7D))
2. In the outbound grid, find the row of your date (outlined) and the ★ cells; hover 07:00 and 09:00 to compare late share and load.
3. Set "Flexible by" to "Exact": the grid shrinks to one day per airport, and the answer still compares the day before, the day after and a week later. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22trip%22%2C%22tflex%22%3A0%7D))
4. Change the trip to LGA → SFO, 20 and 27 December, ± 1 week, and click days in the December calendar. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22trip%22%2C%22tflex%22%3A7%2C%22ta%22%3A9%2C%22tb%22%3A13%2C%22out%22%3A355%2C%22ret%22%3A362%7D))

**Interpretation and uncertainty:** the planner shows what happened on the same dates in 2024; it is a reference, not a forecast, and a single airport-day-hour has few flights. **Dead end and change:** our first version ranked hours by the raw late share and recommended 23:00 at ATL, an hour with 16 departures and none late, which is mostly luck. The planner now ranks hours by the upper end of an 80% confidence interval of the late share (Wilson), so an hour needs both a low share and enough flights; hours with fewer than 15 departures get no grade. Holidays and the weekday of a date differ between years (20 August 2024 was a Tuesday), so a user planning for another year should read the weekday, not only the date.

**What helped and what was hard:** the day × hour grid made the trade-off between "a better day" and "a better hour" visible in one view, and the month calendar showed whether the chosen week was unusual. The thin load bar is hard to read next to the colour; the tooltip gives the exact number of departures.

## Extra finding: unusual days

On 19 July 2024, **16.5% of all flights** in the US were cancelled. That day Allegiant cancelled 58.8%, Endeavor 49.0% and Delta 41.8%. **Delta kept cancelling 38–47% of its flights for four days** (19–22 July), compared with a median day of 0.03%. The event matches the global IT outage of 19 July 2024 (CrowdStrike/Windows); this is outside information, not part of the data. The second-worst day was 15 January (15.9%); we did not check its cause.

![Calendar of 2024, % cancelled, with 19 July selected: the bars compare the airlines on that day](img/report/11_calendar_all.png)

![Calendar for Delta only: four dark days in July](img/report/12_calendar_delta.png)

**Exploration path:** in tab 3, set "Calendar shows" to "Cancellations" and click 19 July to see the airlines ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22when%22%2C%22cal%22%3A%22cx%22%2C%22day%22%3A201%7D)); then choose only Delta in the airline filter ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22when%22%2C%22cal%22%3A%22cx%22%2C%22car%22%3A%5B4%5D%7D)). "Use this day as my window" sets the date bar to that day, and every other view shows 19 July only.

# External User Observation

We let family members and students from our course, who did not build the tool, use the published website to answer one task each that we set in advance. Each participant gets the task on paper, works alone with the website open at its default state, and thinks aloud. We observe without helping, take notes on the sheet below, measure the time to the first answer, and take a screenshot of the view where they stopped. The expected answers were computed from the data (`docs/report-numbers.md`).

| Group | Task given to the participant | Expected answer from the data | Where it is found |
|---|---|---|---|
| 1 | "Find which airline is the most reliable for flights departing from Atlanta (ATL) from May to August." | Endeavor (best average grade; 17.4% late arrivals); Southwest has the fewest cancellations (0.6%) | Tab 1, airport ATL, dates 1 May – 31 Aug ([view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22org%22%3A0%2C%22d0%22%3A122%2C%22d1%22%3A244%7D)) |
| 2 | "Is there a delay in flights during the day if the aircraft's first flight was delayed? And what about the week?" | Yes: 11.7% of 1st flights late, 33.5% of 7th flights; after a 1–3 h late start the share falls from 78.7% to 50.7%; by weekday, Thursday builds up most (+20 points by the 5th flight), Tuesday least (+13) | Tab 2, small multiples by first flight; one line per weekday |
| 3 | "Find an example of an airline with an unusual delay compared with its normal weeks." | Delta, 19–22 July: 38–47% of flights cancelled (median day 0.03%) | Tab 3, calendar, cancellations, airline Delta ([view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22when%22%2C%22cal%22%3A%22cx%22%2C%22car%22%3A%5B4%5D%7D)) |
| 4 | "Find what affects delays the most: the season, the time of day or the airline itself." | The time of day: 7.7% (06:00) to 32.1% (20:00) of departures late, compared with 13.6% to 29.5% between months and 11.7% to 27.7% between airlines | Tab 3, heatmap rows weekday / month / airline |
| 5 | "You fly from Atlanta around 20 August and back from Los Angeles around 15 September; you can move each flight by 3 days. When would you fly?" | Outbound Tue 20 Aug 07:00 (2% late); return Sat 14 Sep 09:00 (none late) or Sun 15 Sep 06:00 | Tab 4 ([view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22trip%22%7D)) |

At the end we ask each participant: "What did you learn about flight delays? Does it change the way you will plan a flight?" This tells us whether the charts and the answer boxes led them to an insight they can explain.

**Observation sheet (one per participant):** participant (relation, experience with charts) · task · time to first answer · answer given · correct / partly / wrong · which tab and controls they used, in order · where they hesitated or asked · what they misread · what they said at the end.

> **[To complete after the observation. Do not make this up.]** For each participant: the task, what they did step by step, the answer and the time it took, where they got stuck or understood something differently.

> **[To complete] Screenshot from the observation:** a screenshot of the view where the participant found (or did not find) the answer.

> **[To complete] Effect on the design:** which observations supported the design (for example, whether the answer box and the grades were understood without help) and what we changed or would change.

# Appendix: Use of AI

### Tools and what they did

- **Gemini:** brainstorming the first idea for the project, and help finding the first data source (Kaggle).
- **ChatGPT:** first code for cleaning the data (which columns to keep and which rows with missing values could be dropped). We replaced this code: in the final version cancelled flights are not deleted but marked.
- **Claude (Anthropic):** suggested richer data sources (BTS with tail numbers); wrote the cleaning and aggregation pipeline, the earlier Streamlit dashboard and, in version 7, the D3 website following our design decisions and the instructor's feedback (parallel coordinates, spaghetti chart, two 0–100% heatmaps, ColorBrewer, filters at the top); wrote the scripts for the report numbers, screenshots, annotations, the delay distribution figure, the 10× benchmark and the design sketches (`scripts/design_sketches.py` draws them in a hand-drawn style from the website's data; the design choices in them are ours); in version 8, implemented the instructor's second round of feedback (per-day tables, date range with flexibility, named grades and chip legends, "How to use" steps, answer boxes, round-trip tab with calendar views) and ran the observation tasks through the site in a headless browser as a test before the user sessions (the fixes are listed under "Reflection and changes"; this test is not a user observation); and helped draft and translate this report.

**Main prompts** (short form): "Search for more data sources on flight delays that will allow better conclusions"; "Download, clean and analyse all the files, upload to GitHub and build a new dashboard"; "Fewer charts, more interaction on each chart, a colour-blind palette, no insight texts"; "Go over all the course presentations and rebuild the project with whatever gives the best and most interactive result: the instructor wants a multi-dimensional snowball, a spaghetti chart, heatmaps with two 0–100 measures and ColorBrewer colours"; "Move the filters from the left side to the top of the page"; "Apply the instructor's comments: a lively legend, a date range with ± days of flexibility instead of ticking months, steps for how to use the tool, calendar views for a round trip (load at the origin on the outbound date and at the destination on the return date), named grades instead of a scale, a coherent story with less work for the user".

### What we accepted, what we changed or rejected, and how we checked correctness

- **Accepted:** the move to BTS, linking by tail number, additive aggregate tables, the D3 rebuild, and in version 8 the per-day tables and the round-trip planner.
- **Changed after our own checks:** the "best hour" ranking of the planner (raw share → cautious estimate), label overlaps on the map and in the spaghetti chart, noisy night-hour cells, airport labels on top of circles, and the inconsistent "late" threshold (74.5% → 73.1%).
- **Rejected:** the first code that deleted rows with missing values; a Data tab inside the dashboard; the causes, weather, route and A/B views of the earlier version, which did not serve our three questions.
- **Direct links:** every "open this view" link stores the whole view state, including brushes on the parallel-coordinate axes, in the address, so each step of an exploration path can be reproduced.
- **Validation:** every number in this report is recomputed from the website's data files by `scripts/report_numbers.py` and was checked against the text. The tables were rebuilt from the cleaned flights by `pipeline/build_tables.py`; after the move to per-day tables, `scripts/report_numbers.py` gave exactly the same numbers as with the previous tables. The answer boxes were checked against the same script for the default view. The screenshots were captured from the website by a script (`tools/capture.js`) and annotated by `tools/annotate.py`, so each one can be reproduced.
