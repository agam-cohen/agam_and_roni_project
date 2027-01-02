"""
Step 2 - build the compact, additive tables that the website reads.

Input : data/work/flights_2024.pkl  (from pipeline/build_data.py)
Output: data/day.bin, data/hour.bin, data/legs.bin, data/prop.bin, data/meta.json

Every table stores counts and sums only (never averages), so any combination
of filters in the browser is an exact re-aggregation.

  day   : day of year x airline x origin(top 40 + other)
          flights, cancelled, departures with known delay, departures 15+ late,
          arrivals with known delay, arrivals 15+ late, arrivals 60+ late, sum of arrival delay
  hour  : day x airline x origin x scheduled departure hour   flights, cancelled, departures, departures 15+ late
  legs  : day x airline x origin x aircraft's n-th flight of the day (1..8+) x lateness of its first departure
          departures, departures 15+ late, sum of departure delay
  prop  : day x airline x origin x previous-arrival-delay bin x ground-time bin
          connections, next departures 15+ late, incoming late minutes, minutes carried on
All tables are sorted by day, and meta.json stores the first row of every day, so a date range is one slice.

Binary layout: each column is a little-endian typed array (the smallest of uint8/uint16/int32 that fits),
4-byte aligned, the whole file gzip-compressed; column offsets are in meta.json.
"""
import gzip, json, sys
from pathlib import Path
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "data" / "work" / "flights_2024.pkl"
OUT = ROOT / "data"

NAMES = {"AA": "American", "AS": "Alaska", "B6": "JetBlue", "DL": "Delta", "F9": "Frontier",
         "G4": "Allegiant", "HA": "Hawaiian", "MQ": "Envoy", "NK": "Spirit", "OH": "PSA",
         "OO": "SkyWest", "UA": "United", "WN": "Southwest", "YX": "Republic", "9E": "Endeavor"}
COORDS = {"ATL": (33.64, -84.43), "DFW": (32.90, -97.04), "DEN": (39.86, -104.67), "ORD": (41.98, -87.90),
          "CLT": (35.21, -80.94), "LAX": (33.94, -118.41), "PHX": (33.43, -112.01), "LAS": (36.08, -115.15),
          "SEA": (47.45, -122.31), "LGA": (40.78, -73.87), "MCO": (28.43, -81.31), "BOS": (42.36, -71.01),
          "DCA": (38.85, -77.04), "SFO": (37.62, -122.38), "DTW": (42.21, -83.35), "EWR": (40.69, -74.17),
          "MSP": (44.88, -93.22), "JFK": (40.64, -73.78), "IAH": (29.99, -95.34), "SLC": (40.79, -111.98),
          "MIA": (25.80, -80.29), "PHL": (39.87, -75.24), "BNA": (36.12, -86.68), "BWI": (39.18, -76.67),
          "SAN": (32.73, -117.19), "FLL": (26.07, -80.15), "AUS": (30.19, -97.67), "MDW": (41.79, -87.75),
          "TPA": (27.98, -82.53), "DAL": (32.85, -96.85), "STL": (38.75, -90.37), "HNL": (21.32, -157.92),
          "RDU": (35.88, -78.79), "PDX": (45.59, -122.60), "HOU": (29.65, -95.28), "SMF": (38.70, -121.59),
          "IAD": (38.95, -77.46), "SJC": (37.36, -121.93), "MSY": (29.99, -90.26), "MCI": (39.30, -94.71)}


CITY = {"ATL": "Atlanta", "DFW": "Dallas/Fort Worth", "DEN": "Denver", "ORD": "Chicago O'Hare", "CLT": "Charlotte",
        "LAX": "Los Angeles", "PHX": "Phoenix", "LAS": "Las Vegas", "SEA": "Seattle", "LGA": "New York LaGuardia",
        "MCO": "Orlando", "BOS": "Boston", "DCA": "Washington Reagan", "SFO": "San Francisco", "DTW": "Detroit",
        "EWR": "Newark", "MSP": "Minneapolis", "JFK": "New York JFK", "IAH": "Houston Bush", "SLC": "Salt Lake City",
        "MIA": "Miami", "PHL": "Philadelphia", "BNA": "Nashville", "BWI": "Baltimore", "SAN": "San Diego",
        "FLL": "Fort Lauderdale", "AUS": "Austin", "MDW": "Chicago Midway", "TPA": "Tampa", "DAL": "Dallas Love Field",
        "STL": "St. Louis", "HNL": "Honolulu", "RDU": "Raleigh-Durham", "PDX": "Portland", "HOU": "Houston Hobby",
        "SMF": "Sacramento", "IAD": "Washington Dulles", "SJC": "San Jose", "MSY": "New Orleans", "MCI": "Kansas City"}


def tables(d):
    """Every table is keyed by day of year (doy) and sorted by it, so a date range is one contiguous slice."""
    top = d["origin"].value_counts().index[:40].tolist()
    origins = top + ["OTHER"]
    d["o"] = np.where(d["origin"].isin(top), d["origin"].astype(str), "OTHER")
    carriers = sorted(d["carrier"].astype(str).unique())
    d["ci"] = d["carrier"].astype(str).map({c: i for i, c in enumerate(carriers)}).astype("int16")
    d["oi"] = d["o"].map({a: i for i, a in enumerate(origins)}).astype("int16")
    d["doy"] = pd.to_datetime(d["date"]).dt.dayofyear.astype("int16")
    op = d["cancelled"] == 0
    d["dep15i"] = (d["dep_delay"] >= 15).astype("int32")
    d["arr15i"] = (d["arr_delay"] >= 15).astype("int32")
    d["arr60i"] = (d["arr_delay"] >= 60).astype("int32")
    d["arrn"] = d["arr_delay"].notna().astype("int32")
    d["depn"] = d["dep_delay"].notna().astype("int32")
    d["arrsum"] = d["arr_delay"].fillna(0).round().astype("int64")
    d["depsum"] = d["dep_delay"].fillna(0).round().astype("int64")

    day = d.groupby(["doy", "ci", "oi"], observed=True).agg(
        f=("ci", "size"), cx=("cancelled", "sum"), dn=("depn", "sum"), d15=("dep15i", "sum"),
        an=("arrn", "sum"), a15=("arr15i", "sum"), a60=("arr60i", "sum"), asum=("arrsum", "sum")).reset_index()
    hour = d.groupby(["doy", "ci", "oi", "dep_hour"], observed=True).agg(
        f=("ci", "size"), cx=("cancelled", "sum"), dn=("depn", "sum"), d15=("dep15i", "sum")).reset_index()

    x = d[op & d["leg"].notna() & d["dep_delay"].notna()].copy()
    x["L"] = np.minimum(x["leg"], 8).astype("int16")
    fd = x["first_dep_delay"]
    x["fb"] = np.select([fd.isna(), fd < 15, fd < 60, fd < 180], [4, 0, 1, 2], 3).astype("int16")
    legs = x.groupby(["doy", "ci", "oi", "L", "fb"], observed=True).agg(
        n=("ci", "size"), d15=("dep15i", "sum"), dsum=("depsum", "sum")).reset_index()

    y = x[x["prev_arr_delay"].notna() & x["turn_buffer"].notna() & (x["turn_buffer"] > 0)].copy()
    pa, tb = y["prev_arr_delay"], y["turn_buffer"]
    y["pb"] = np.select([pa < 15, pa < 30, pa < 60, pa < 120], [0, 1, 2, 3], 4).astype("int16")
    y["bb"] = np.select([tb < 30, tb < 45, tb < 60, tb < 90, tb < 120], [0, 1, 2, 3, 4], 5).astype("int16")
    late_in = pa.clip(lower=0)
    y["ins"] = late_in.round().astype("int64")
    y["car"] = np.minimum(late_in, y["dep_delay"].clip(lower=0)).round().astype("int64")
    prop = y.groupby(["doy", "ci", "oi", "pb", "bb"], observed=True).agg(
        n=("ci", "size"), d15=("dep15i", "sum"), ins=("ins", "sum"), car=("car", "sum")).reset_index()
    meta = dict(N=int(len(d)), carriers=carriers, origins=origins, ops=int(op.sum()), conn=int(len(y)), legs_n=int(len(x)))
    T = dict(day=day, hour=hour, legs=legs, prop=prop)
    for k in T: T[k] = T[k].sort_values(list(T[k].columns[:list(T[k].columns).index("doy") + 1]) + [c for c in T[k].columns if c in ("ci", "oi")]).reset_index(drop=True)
    return T, meta


def pack(df, name, key_cols):
    """Pack every column as the smallest unsigned/signed type that holds it; add a per-day row index."""
    man, buf = [], b""
    for c in df.columns:
        a = df[c].to_numpy()
        dt = next(t for t in ("uint8", "uint16", "int32") if np.iinfo(t).min <= a.min() and a.max() <= np.iinfo(t).max)
        buf += b"\0" * ((-len(buf)) % 4)
        man.append(dict(c=c, t=dt, o=len(buf), n=len(a)))
        buf += a.astype(dt).tobytes()
    (OUT / f"{name}.bin").write_bytes(gzip.compress(buf, 9))
    doy = df["doy"].to_numpy()
    start = np.searchsorted(doy, np.arange(1, 368)).tolist()   # rows of day k are start[k-1] .. start[k]-1
    return dict(rows=len(df), cols=man, bytes=len(buf), start=start)


if __name__ == "__main__":
    T, meta = tables(pd.read_pickle(SRC))
    M = {k: pack(v, k, None) for k, v in T.items()}
    meta["names"] = [NAMES[c] for c in meta["carriers"]]
    meta["coords"] = {k: list(v) for k, v in COORDS.items()}
    meta["city"] = CITY
    meta["tables"] = M
    for old in ("cube", "daily"):
        (OUT / f"{old}.bin").unlink(missing_ok=True)
    (OUT / "meta.json").write_text(json.dumps(meta))
    print({k: (v["rows"], v["bytes"]) for k, v in M.items()})
