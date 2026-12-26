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

**Tools and acknowledgements:** Python (pandas, numpy) for preparation; D3.js v7 and topojson for the website; GitHub Pages for hosting; Puppeteer for reproducible screenshots. AI tools: Gemini, ChatGPT and Claude (details in the appendix).

# Introduction

The goal of this project is to give travellers and trip planners an interactive visual tool to decide when to fly, from which airports and with which airline, so that the risk of a delay is as low as possible. The main focus is the real reliability of airlines. The tool goes beyond a single average delay. It shows each airline's profile across several reliability measures at once, how a delay on one flight of an aircraft carries over to its next flights on the same day (the "snowball effect"), and in which hours, airports and days the risk is highest.

The website is organised around three questions, one tab each. Filters for airline, origin airport, months and weekdays sit in a bar at the top of the page and apply to every view.

![The website in its default state: question tabs, the filter bar and the first view](img/report/01_overview.png)

# Analysis and Design

## WHAT

We chose the domain of commercial aviation and on-time performance. In our first draft we used a sample file from Kaggle with 8,837 flights. That file had no aircraft tail number, so we could not follow one aircraft through the day and test the snowball effect directly. For this reason we moved to the official source: **all 7,079,061 domestic US flights of 2024** from BTS.

Each record is one scheduled flight (operated, cancelled or diverted). After cleaning we kept **7,079,061 rows × 35 columns**, covering 15 airlines and 348 origin airports.

### Variable types and their spatial and time features

- **Temporal:** date, month, day of the week, scheduled departure hour (local time at the origin).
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
- The website never stores averages. It stores **counts and sums** in four additive tables, so any filter combination is an exact re-aggregation in the browser:

| Table | Rows | Dimensions |
|---|---|---|
| cube | 382,579 | airline × origin (top 40 + other) × month × weekday × departure hour |
| legs | 369,208 | airline × origin × month × weekday × aircraft's n-th flight × first-flight delay |
| prop | 324,856 | airline × origin × month × weekday × previous-arrival delay × ground time |
| daily | 152,748 | day of the year × airline × origin |

In total 1,229,391 rows and 5 MB of compressed binary files.

### Checks, distributions and limits

- Departure delay is strongly skewed to the right: the median is **−2 minutes** (most flights leave early), the mean is **12.6 minutes**, the 90th percentile is 44 minutes, the 99th percentile is 216 minutes, and 1.5% of flights leave 3 hours late or more. The mean alone is misleading, so the tool uses threshold shares throughout and shows the mean only as one axis among six.
![Distribution of departure delays in 2024: the median is below zero and a long tail continues to more than 3 hours](img/report/00_distribution.png)

- A script (`scripts/report_numbers.py`) recomputes every number in this report from the website's own data files; the output is in `docs/report-numbers.md`. Its totals match the source files (7,079,061 flights, 20.6% of departures late, 1.36% cancelled).
- Every view states its population and n, and cells with too few flights (heatmap: fewer than 100, propagation: fewer than 50, calendar: fewer than 5) are drawn grey instead of being coloured.
- **Limits:** one year only. Ground time is the planned time, not the actual one. A delay also depends on the airport and on traffic, not only on the airline. US data only, so we cannot test flights in Europe or the effect of a security situation. The map shows only the 40 busiest origin airports (all others are grouped as "Other airports" in the airport filter).

### Scalability test (10 times the data)

- **Method:** the website does not read single flights but the aggregate tables. Opening the site with `?scale=10` loads every table ten times (synthetic replicas) before any view is drawn: **1,229,391 rows become 12,293,910**, standing for 70.8 million flights. Every count becomes ten times larger and every rate stays exactly the same, so the test isolates volume. A yellow banner marks the mode, and the footer shows the rows in memory and the render time of the current view.
- **Result** (`tools/bench.js`, headless Chrome, median of 5 renders, `docs/benchmark-10x.txt`):

| | 1× | 10× |
|---|---|---|
| Rows in memory | 1,229,391 | 12,293,910 |
| View 1 (airlines) | 25 ms | 127 ms |
| View 2 (snowball) | 28 ms | 205 ms |
| View 3 (when and where) | 33 ms | 166 ms |
| JavaScript memory | 30 MB | 222 MB |

Each filter change is recomputed from all rows, and at 10× a view still updates in about 0.1–0.2 seconds, so brushing, hovering and clicking stay fluid. The charts look the same, because they show rates.

- **What we did not test:** the cleaning pipeline was not run on 70.8 million raw rows (the clean table alone takes about 2 GB in memory at 1×), and replicas add no variety (more routes, airlines or years). A design that sent single flights to the browser would not scale; the early aggregation is what makes it work.

![10× test mode: the banner marks the mode and the footer shows 12,293,910 rows in memory and the render time](img/report/13_scale_10x.png)

# Task Abstraction

## WHY

Our target users are private and business travellers who are planning a flight. They want to choose an airline, an origin airport and a time with a low risk of disruption, and they want to know whether one delay will ruin the rest of their trip.

### Main questions and analytic tasks

| Domain question | Abstract task (action → target) | Why a visualization is needed |
|---|---|---|
| 1. Which airline is really reliable, and which only looks reliable? | **Compare** multivariate profiles, **identify** outliers and rank changes, **filter** by several conditions | Six measures for 15 airlines: a table hides which airlines change rank between measures; the crossings show it at once. |
| 2. Does one late flight make the rest of the aircraft's day late? | **Discover** the trend along an aircraft's flight sequence and **compare** it across groups (airline, airport, month, weekday, first-flight delay) | The effect is a shape (rise, flatten, recover) that differs between groups; it is only visible when many groups are drawn on the same axes. |
| 3. When and where is the risk highest, and which days were unusual? | **Locate** extremes in hour × day, hour × airline and on the map; **identify** outliers in time | The pattern is two-dimensional (hour and weekday, airport and volume); single numbers or bar charts would hide where the high values sit. |

# Design Space Exploration

## HOW

### Comparing design options for the main tasks

- **Airline reliability.** Earlier versions used a multi-dimensional scatter plot (two chosen measures, size = flights) with a slope chart for two rankings. It answered "which measure ranks an airline differently" only two measures at a time. We compared it with a metrics table, small-multiple bar charts and **parallel coordinates**, and chose parallel coordinates with a linked **heat table**. Parallel coordinates show all six measures in one view (expressiveness: one line = one airline, every axis keeps its own unit), and crossing lines reveal rank changes directly (effectiveness: position is the most accurate channel). Two choices from the lecture make it readable: an **"Up = better"** orientation (the axes where low values are good are inverted, so a reliable airline stays high) and an optional **shared 0–100% scale** to compare magnitudes rather than ranks. The heat table gives the exact values that parallel coordinates do not.

![Design sketch for task 1: two rejected options and the selected parallel coordinates with a heat table (drawn from the real values)](img/sketches/task1_airlines.png)

![Earlier prototype: reliability scatter plot with a slope chart, two measures at a time](img/prototype/04_reliability_scatter.png)

- **The snowball effect.** Earlier versions showed one line by the aircraft's flight number, split only by the first flight's delay, with a diverging heatmap of minutes passed on. Following the instructor's feedback, the view is now **multi-dimensional**: a **spaghetti chart** where the user chooses what one line stands for (airline, origin airport, month, weekday or first-flight delay) and can split it into **small multiples** (by first-flight delay or season). All lines are muted grey and the user highlights the ones of interest, the hybrid recommended in the time-visualization lecture. A **"Change vs 1st flight"** option indexes every line to zero, so the user compares how much the delay grows rather than where each group starts. We rejected a Sankey diagram (unreadable after four flights) and a scatter plot of 5.1 million connections (too dense).
- **Propagation heatmaps.** The earlier heatmap used a diverging scale around zero (minutes gained or lost). Following the instructor's feedback, it is now **two heatmaps with measures between 0 and 100%** on a fixed scale: "% of next departures 15+ minutes late" and "% of the incoming delay passed on". A fixed 0–100 scale shows where values are high in absolute terms, not only relative to their neighbours.

![Design sketch for task 2: Sankey and the earlier single line with a diverging heatmap rejected; spaghetti chart with two 0–100 % heatmaps selected](img/sketches/task2_snowball.png)

![Earlier prototype: diverging propagation heatmap (replaced by two 0–100 % measures)](img/prototype/02_propagation_heatmap.png)

- **Time and place.** For time patterns we compared a multi-series line chart (seven tangled lines) and a radial clock (angles are compared less accurately) with a **heatmap** of departure hour × a row the user chooses (weekday, month, airline or airport), with marginal bars for the row and hour totals. For place we chose a **symbol map** (circle area = flights, colour = risk), as in the Red Alert example from the lecture, over a choropleth, because states are not a meaningful unit for airports. For unusual days we chose a **calendar heatmap**, which aligns weekdays and weeks, over a daily line chart.

![Design sketch for task 3: radial clock, tangled lines, choropleth and daily line rejected; hour heatmap, symbol map and calendar selected](img/sketches/task3_when_where.png)

### Implementation: marks, channels and interaction

- **Marks and channels:** lines (airlines, groups), rectangles (heatmap and calendar cells), circles (airports). Position for quantitative values, lightness for risk, area for volume, hue only for highlighted items.
- **Colour (ColorBrewer):** sequential **OrRd** for every delay measure on every view (darker = worse), **PuBu** for the second propagation measure, **Reds** for cancellations, greys for context and volume, and **Dark2** for highlighted lines. All ramps rise in lightness, so they remain readable with colour-vision deficiencies, and highlighted lines also carry direct labels.
- **Layout:** following the instructor's feedback, the filters moved from a left side panel to a **bar at the top of the page**, and each chart's own controls sit in a toolbar directly above it, so the user changes the chart next to the place where the effect is visible.
- **Interaction:** global filters; hover tooltips with n on every mark; click to highlight airlines or groups (a highlighted airline stays highlighted between views 1 and 2); brushing on the parallel-coordinate axes (combined with AND); dragging an axis title to reorder axes; clicking an airport on the map to filter every view to it; clicking a calendar day to compare the airlines on that day; sorting the heat table by any column.
- **Reproducible state:** every setting is stored in the address. **Copy link** reproduces the exact view and **Reset** returns to the default. Each exploration path below gives the steps to reach the view.
- **Labels and reading aids:** each chart has a question as its title, a line with the population, n and active filters, a "How to read" line and definitions at the bottom. Line labels are placed at the right end with leader lines and pushed apart so they never overlap.

### Reflection and changes after testing and feedback

- **Moving from Kaggle to BTS:** in the original sample the day-level test was inconclusive (morning–evening correlation ρ = 0.07, p = 0.16). Without tail numbers we could not test the hypothesis. At the aircraft level the answer flipped (see Finding 2).
- **From Streamlit to a D3 website (version 7):** the earlier Streamlit dashboard had more than a dozen charts across several tabs. Clicks on heatmaps were often lost, the side panel took a quarter of the screen, and some views (causes, weather, routes, A/B comparison) answered questions outside our three main tasks. Following the instructor's comments ("only visualizations that explain the question"), we rebuilt the tool around three questions with seven coordinated views, published as a static site.
- **Instructor feedback applied:** multi-dimensional snowball as a spaghetti chart; propagation heatmaps as two 0–100% measures instead of values above and below zero; ColorBrewer palettes; filters at the top instead of the left.
- **Definition made consistent:** "late" is now ≥ 15 minutes everywhere. The earlier version counted an incoming plane as late only above 15 minutes, which gave 74.5%; with ≥ 15 the share is 73.1%.
- **Small-cell noise:** in the first version of the hour heatmap, night hours with a few hundred flights looked as dark as the evening peak. Cells with fewer than 100 flights are now grey, and the "fit to data" colour scale ignores them.

# Results and Findings

## 1. Airline reliability: one average hides very different profiles

**Starting point and expectation:** we expected an airline with a low share of late arrivals to also be good at cancellations and at stopping delays from spreading.

**The finding: the ranking depends on the measure.**

- **Southwest** is 7th of 15 on arrivals 15+ minutes late (20.6%) and has the lowest cancellation rate (0.8%), but it is **last** on both snowball measures: after a late incoming plane, **86.8%** of its next departures leave late (Republic: 58.0%), and **86.3%** of the incoming delay is passed on.
- **Republic** is best on late arrivals (14.1%) and mean delay (−1.8 minutes) but only 11th on cancellations (1.8%).
- **Alaska** is 11th on 15+ minute delays (22.1%) but 3rd on 60+ minute delays (5.3%): it is often a little late but rarely very late.
- **Frontier** is last on 15+ minute (28.7%) and 60+ minute (11.5%) delays and shares the highest cancellation rate (2.3%) with Endeavor.

![Parallel coordinates with Southwest, Republic and Alaska highlighted ("Up = better")](img/report/02_pc_profiles.png)

![Heat table sorted by "Left late after a late incoming plane"](img/report/03_heat_table.png)

**Exploration path**

1. Open the website (tab 1 opens by default). All six axes point "up = better". ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22pin%22%3A%5B13%2C14%2C2%5D%7D))
2. Click the Southwest line: it is high on cancellations and drops to the bottom on the two snowball axes. Click Republic and Alaska to compare. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22pin%22%3A%5B13%2C14%2C2%5D%7D))
3. Brush the "Cancelled" axis below 1.2%: only Southwest, Delta, Hawaiian and SkyWest remain, and their lines separate on the snowball axes. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22pin%22%3A%5B13%5D%2C%22br%22%3A%7B%22cx%22%3A%5B0.5%2C1.2%5D%7D%7D))
4. In the heat table, click the column "Left late after a late incoming plane" to sort: Southwest is 15th. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22sort%22%3A%22snow%22%2C%22pin%22%3A%5B13%5D%7D))
5. Switch "Axis scales" to "Shared 0–100 %": the differences on lateness and cancellations shrink to a few points, while the snowball axes still spread from 58% to 87%. **Dead end:** for comparing airlines on lateness this scale did not help (all lines look almost flat there), so we went back to the default "Own range". ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22pscale%22%3A%22shared%22%2C%22pin%22%3A%5B13%2C14%2C2%5D%7D))

**Interpretation and uncertainty:** the data supports the claim that no single measure describes reliability. Southwest's pattern fits its network (many short point-to-point legs with short ground times), so a delay has little time to be absorbed. This is an explanation we did not test directly. Differences of 1–2 points in the middle of the table are not meaningful for a traveller. All values are rates over a whole year, so an airline can differ by airport and season: the airport and month filters let the user check this.

**What helped and what was hard:** crossings made rank changes visible at once. With many lines close together, clicking one is hard, so the airline names at the right end and the heat table rows are also clickable.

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

1. Open tab 2. The default shows one line per airline; the dashed line is all flights. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22snowball%22%2C%22pin%22%3A%5B13%2C7%5D%7D))
2. Click Southwest and Hawaiian (or use their names at the right end). ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22snowball%22%2C%22pin%22%3A%5B13%2C7%5D%7D))
3. Set "Small multiples by" to "How late the first flight was". Our first reading was that late first flights simply stay late; the third panel shows the lines falling instead (a change of direction in our analysis). ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22snowball%22%2C%22facet%22%3A%22fb%22%7D))
4. Set "One line per" to "Month" and "Values" to "Change vs 1st flight"; highlight Jul and Feb. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22snowball%22%2C%22lineBy%22%3A%22month%22%2C%22vals%22%3A%22chg%22%2C%22pin2%22%3A%5B7%2C2%5D%7D))
5. **Dead end:** set "One line per" to "Origin airport": 41 lines overlap and no single airport stands out, so we left the airport question to tab 3 (map) and used the airport filter instead. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22snowball%22%2C%22lineBy%22%3A%22origin%22%7D))
6. In the two heatmaps, hover the cell "15–29 min" × "<30": the same cell is outlined in both maps.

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

**Exploration path**

1. Open tab 3. The heatmap shows hour × weekday; hover Friday 20:00. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22when%22%7D))
2. Change "Rows" to "Airline": rows are sorted from best to worst; the Southwest row darkens from left to right. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22when%22%2C%22rows%22%3A%22carrier%22%7D))
3. On the map, click BWI: every view now shows flights from BWI only. Click it again to clear the filter. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22when%22%2C%22org%22%3A23%7D))
4. **Dead end:** we expected the largest hubs to be the worst, so we first looked at Atlanta (ATL), the busiest airport: at 19.7% it is close to the national average (20.6%). Volume does not explain risk, so we compared colour, not circle size, on the map.
5. Select the months Jun–Aug ("summer" preset) to check that the evening peak holds in summer. ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22when%22%2C%22mon%22%3A%5B6%2C7%2C8%5D%7D))

**Interpretation and uncertainty:** the hour effect is consistent with Finding 2 (aircraft flying their 4th or 5th leg in the evening). Airport differences also reflect weather, airspace congestion and the airlines that dominate each airport, which this view does not separate. Night hours (00:00–04:00) have few flights and are greyed out where n < 100.

**What helped and what was hard:** the marginal bars made the hour effect visible before reading individual cells. "Fit to data" was needed: on the fixed 0–100% scale almost all cells look pale, because most rates are between 5% and 35%. We kept both options and made the fixed scale the default for the propagation heatmaps, where values cover the whole range.

## Extra finding: unusual days

On 19 July 2024, **16.5% of all flights** in the US were cancelled. That day Allegiant cancelled 58.8%, Endeavor 49.0% and Delta 41.8%. **Delta kept cancelling 38–47% of its flights for four days** (19–22 July), compared with a median day of 0.03%. The event matches the global IT outage of 19 July 2024 (CrowdStrike/Windows); this is outside information, not part of the data. The second-worst day was 15 January (15.9%); we did not check its cause.

![Calendar of 2024, % cancelled, with 19 July selected: the bars compare the airlines on that day](img/report/11_calendar_all.png)

![Calendar for Delta only: four dark days in July](img/report/12_calendar_delta.png)

**Exploration path:** in tab 3, keep "Calendar shows: % cancelled" and click 19 July to see the airlines ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22when%22%2C%22day%22%3A201%7D)); then choose only Delta in the airline filter ([open this view](https://agam-cohen.github.io/agam_and_roni_project/#%7B%22tab%22%3A%22when%22%2C%22car%22%3A%5B4%5D%7D)).

# External User Observation

We chose to let family members and other students from our course use the website to answer a question we set for each of them in advance. We divided the participants into groups. The expected answers were computed from the data (`docs/report-numbers.md`).

- **Group 1:** "Find which airline is the most reliable for flights departing from Atlanta (ATL) from May to August."
- **Group 2:** "Is there a delay in flights during the day if the aircraft's first flight was delayed? And what about the week?"
- **Group 3:** "Find an example of an airline with an unusual delay compared with its normal weeks."
- **Group 4:** "Find what affects delays the most: the season, the time of day or the airline itself."

At the end we asked each participant: "What did you learn about flight delays? Does it change the way you will plan a flight?" This tells us whether the charts, without explaining text, led them to an insight.

> **[To complete after the observation. Do not make this up.]** Describe what each participant did, where they got stuck or understood something differently, and how long it took.

> **[To complete] Screenshot from the observation:** a screenshot of the path the participant took on the website.

> **[To complete] Effect on the design:** how the observation supported or changed design or labelling decisions.

# Appendix: Use of AI

### Tools and what they did

- **Gemini:** brainstorming the first idea for the project, and help finding the first data source (Kaggle).
- **ChatGPT:** first code for cleaning the data (which columns to keep and which rows with missing values could be dropped). We replaced this code: in the final version cancelled flights are not deleted but marked.
- **Claude (Anthropic):** suggested richer data sources (BTS with tail numbers); wrote the cleaning and aggregation pipeline, the earlier Streamlit dashboard and, in version 7, the D3 website following our design decisions and the instructor's feedback (parallel coordinates, spaghetti chart, two 0–100% heatmaps, ColorBrewer, filters at the top); wrote the scripts for the report numbers, screenshots, annotations, the delay distribution figure, the 10× benchmark and the design sketches (`scripts/design_sketches.py` draws them in a hand-drawn style from the website's data; the design choices in them are ours); and helped draft and translate this report.

**Main prompts** (short form): "Search for more data sources on flight delays that will allow better conclusions"; "Download, clean and analyse all the files, upload to GitHub and build a new dashboard"; "Fewer charts, more interaction on each chart, a colour-blind palette, no insight texts"; "Go over all the course presentations and rebuild the project with whatever gives the best and most interactive result: the instructor wants a multi-dimensional snowball, a spaghetti chart, heatmaps with two 0–100 measures and ColorBrewer colours"; "Move the filters from the left side to the top of the page".

### What we accepted, what we changed or rejected, and how we checked correctness

- **Accepted:** the move to BTS, linking by tail number, additive aggregate tables, and the D3 rebuild.
- **Changed after our own checks:** label overlaps on the map and in the spaghetti chart, noisy night-hour cells, airport labels on top of circles, and the inconsistent "late" threshold (74.5% → 73.1%).
- **Rejected:** the first code that deleted rows with missing values; a Data tab inside the dashboard; the causes, weather, route and A/B views of the earlier version, which did not serve our three questions.
- **Direct links:** every "open this view" link stores the whole view state, including brushes on the parallel-coordinate axes, in the address, so each step of an exploration path can be reproduced.
- **Validation:** every number in this report is recomputed from the website's data files by `scripts/report_numbers.py` and was checked against the text. The tables were rebuilt from the cleaned flights and compared byte by byte with the files the site loads. The screenshots were captured from the website by a script (`tools/capture.js`) and annotated by `tools/annotate.py`, so each one can be reproduced.
