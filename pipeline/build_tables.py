"""
Step 2 - build the compact, additive tables that the website reads.

Input : data/work/flights_2024.pkl  (from pipeline/build_data.py)
Output: data/cube.bin, data/legs.bin, data/prop.bin, data/daily.bin, data/meta.json

Every table stores counts and sums only (never averages), so any combination
of filters in the browser is an exact re-aggregation.

  cube  : airline x origin(top 40 + other) x month x weekday x departure hour
          flights, cancelled, departures with known delay, departures 15+ late,
          arrivals with known delay, arrivals 15+ late, arrivals 60+ late, sum of arrival delay
  legs  : airline x origin x month x weekday x aircraft's n-th flight of the day (1..8+)
          x lateness of that aircraft's first departure of the day
          departures, departures 15+ late, sum of departure delay
  prop  : airline x origin x month x weekday x previous-arrival-delay bin x ground-time bin
          connections, next departures 15+ late, incoming late minutes, minutes carried on
  daily : day of year x airline x origin   flights, cancelled, departures, departures 15+ late

Binary layout: each column is a little-endian typed array (uint8/uint16/int32),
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


def tables(d):
    top = d["origin"].value_counts().index[:40].tolist()
    origins = top + ["OTHER"]
    d["o"] = np.where(d["origin"].isin(top), d["origin"].astype(str), "OTHER")
    carriers = sorted(d["carrier"].astype(str).unique())
    d["ci"] = d["carrier"].astype(str).map({c: i for i, c in enumerate(carriers)}).astype("int16")
    d["oi"] = d["o"].map({a: i for i, a in enumerate(origins)}).astype("int16")
    op = d["cancelled"] == 0
    d["dep15i"] = (d["dep_delay"] >= 15).astype("int32")
    d["arr15i"] = (d["arr_delay"] >= 15).astype("int32")
    d["arr60i"] = (d["arr_delay"] >= 60).astype("int32")
    d["arrn"] = d["arr_delay"].notna().astype("int32")
    d["depn"] = d["dep_delay"].notna().astype("int32")
    d["arrsum"] = d["arr_delay"].fillna(0).round().astype("int64")
    d["depsum"] = d["dep_delay"].fillna(0).round().astype("int64")

    cube = d.groupby(["ci", "oi", "month", "dow", "dep_hour"], observed=True).agg(
        f=("ci", "size"), cx=("cancelled", "sum"), dn=("depn", "sum"), d15=("dep15i", "sum"),
        an=("arrn", "sum"), a15=("arr15i", "sum"), a60=("arr60i", "sum"), asum=("arrsum", "sum")).reset_index()

    x = d[op & d["leg"].notna() & d["dep_delay"].notna()].copy()
    x["L"] = np.minimum(x["leg"], 8).astype("int16")
    fd = x["first_dep_delay"]
    x["fb"] = np.select([fd.isna(), fd < 15, fd < 60, fd < 180], [4, 0, 1, 2], 3).astype("int16")
    legs = x.groupby(["ci", "oi", "month", "dow", "L", "fb"], observed=True).agg(
        n=("ci", "size"), d15=("dep15i", "sum"), dsum=("depsum", "sum")).reset_index()

    y = x[x["prev_arr_delay"].notna() & x["turn_buffer"].notna() & (x["turn_buffer"] > 0)].copy()
    pa, tb = y["prev_arr_delay"], y["turn_buffer"]
    y["pb"] = np.select([pa < 15, pa < 30, pa < 60, pa < 120], [0, 1, 2, 3], 4).astype("int16")
    y["bb"] = np.select([tb < 30, tb < 45, tb < 60, tb < 90, tb < 120], [0, 1, 2, 3, 4], 5).astype("int16")
    late_in = pa.clip(lower=0)
    y["ins"] = late_in.round().astype("int64")
    y["car"] = np.minimum(late_in, y["dep_delay"].clip(lower=0)).round().astype("int64")
    prop = y.groupby(["ci", "oi", "month", "dow", "pb", "bb"], observed=True).agg(
        n=("ci", "size"), d15=("dep15i", "sum"), ins=("ins", "sum"), car=("car", "sum")).reset_index()

    d["doy"] = pd.to_datetime(d["date"]).dt.dayofyear.astype("int16")
    daily = d.groupby(["doy", "ci", "oi"], observed=True).agg(
        f=("ci", "size"), cx=("cancelled", "sum"), dn=("depn", "sum"), d15=("dep15i", "sum")).reset_index()
    meta = dict(N=int(len(d)), carriers=carriers, origins=origins, ops=int(op.sum()), conn=int(len(y)), legs_n=int(len(x)))
    return dict(cube=cube, legs=legs, prop=prop, daily=daily), meta


def pack(df, name, cols):
    man, buf = [], b""
    for c, dt in cols:
        a = df[c].to_numpy()
        assert np.iinfo(dt).min <= a.min() and a.max() <= np.iinfo(dt).max, (name, c)
        buf += b"\0" * ((-len(buf)) % 4)
        man.append(dict(c=c, t=np.dtype(dt).name, o=len(buf), n=len(a)))
        buf += a.astype(dt).tobytes()
    (OUT / f"{name}.bin").write_bytes(gzip.compress(buf, 9))
    return dict(rows=len(df), cols=man, bytes=len(buf))


if __name__ == "__main__":
    T, meta = tables(pd.read_pickle(SRC))
    u8, u16, i32 = "uint8", "uint16", "int32"
    M = {"cube": pack(T["cube"].sort_values(["ci", "oi", "month", "dow", "dep_hour"]), "cube",
                      [("ci", u8), ("oi", u8), ("month", u8), ("dow", u8), ("dep_hour", u8), ("f", u16), ("cx", u16),
                       ("dn", u16), ("d15", u16), ("an", u16), ("a15", u16), ("a60", u16), ("asum", i32)]),
         "legs": pack(T["legs"], "legs", [("ci", u8), ("oi", u8), ("month", u8), ("dow", u8), ("L", u8), ("fb", u8),
                                          ("n", u16), ("d15", u16), ("dsum", i32)]),
         "prop": pack(T["prop"], "prop", [("ci", u8), ("oi", u8), ("month", u8), ("dow", u8), ("pb", u8), ("bb", u8),
                                          ("n", u16), ("d15", u16), ("ins", i32), ("car", i32)]),
         "daily": pack(T["daily"], "daily", [("doy", u16), ("ci", u8), ("oi", u8), ("f", u16), ("cx", u16),
                                             ("dn", u16), ("d15", u16)])}
    meta["names"] = [NAMES[c] for c in meta["carriers"]]
    meta["coords"] = {k: list(v) for k, v in COORDS.items()}
    meta["tables"] = M
    (OUT / "meta.json").write_text(json.dumps(meta))
    print({k: v["rows"] for k, v in M.items()})
