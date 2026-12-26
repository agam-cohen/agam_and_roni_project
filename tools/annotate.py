"""Draw report annotations (outlines, labels, leader lines) on the captured figures.
Input: docs/img/raw/*.png + targets.json (from tools/capture.js) ; Output: docs/img/report/*.png
Coordinates are CSS pixels of the captured card; the captures are at 2x."""
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
RAW, OUT = ROOT / "docs/img/raw", ROOT / "docs/img/report"
OUT.mkdir(parents=True, exist_ok=True)
ACC, INK = (217, 72, 43), (29, 33, 39)
S = 2
try:
    FONT = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 13 * S)
except OSError:
    FONT = ImageFont.load_default()
T = json.loads((RAW / "targets.json").read_text())

def shape(d, kind, x, y, w, h):
    x0, y0, x1, y1 = [v * S for v in (x, y, x + w, y + h)]
    for col, wd in (((255, 255, 255), 9), (ACC, 4)):
        if kind == "ellipse": d.ellipse([x0, y0, x1, y1], outline=col, width=wd)
        else: d.rounded_rectangle([x0, y0, x1, y1], radius=6, outline=col, width=wd)

def label(d, text, x, y, to=None):
    tw = d.textlength(text, font=FONT); pad = 6 * S
    box = [x * S, y * S, x * S + tw + 2 * pad, y * S + 13 * S + 2 * pad]
    if to:
        tx, ty = to; cx = min(max(tx * S, box[0]), box[2]); cy = box[1] if ty * S < box[1] else box[3]
        d.line([cx, cy, tx * S, ty * S], fill=(255, 255, 255), width=7); d.line([cx, cy, tx * S, ty * S], fill=ACC, width=3)
    d.rounded_rectangle(box, radius=7, fill=(255, 255, 255), outline=ACC, width=3)
    d.text((box[0] + pad, box[1] + pad - 2), text, font=FONT, fill=INK)

def tgt(fid, i, pad=3):
    t = T[fid]["targets"][i]; return t["x"] - pad, t["y"] - pad, t["w"] + 2 * pad, t["h"] + 2 * pad

MANUAL = {
 "02_pc_profiles": [("ellipse", (760, 470, 300, 50)), ("label", "Southwest: last of 15 on both snowball measures", (470, 540), (800, 500)),
                    ("ellipse", (425, 380, 44, 44)), ("label", "Republic: best on lateness, 11th on cancellations", (150, 456), (447, 424))],
 "03_heat_table": [("box", "t0"), ("label", "Southwest: 7th on arrival lateness, 15th after a late incoming plane", (330, 488), None)],
 "04_spaghetti_airlines": [("ellipse", (50, 502, 30, 30)), ("label", "Southwest, 1st flight: 6.7 %", (88, 525), (78, 517)),
                           ("ellipse", (670, 342, 30, 30)), ("label", "5th flight: 35.7 % (+29 points)", (560, 300), (685, 342)),
                           ("label", "Hawaiian: almost no build-up", (400, 525), (450, 500))],
 "05_spaghetti_first_flight": [("box", "t0"), ("label", "First flight on time: 13 % → 33 %", (70, 380), None),
                               ("box", "t1"), ("label", "First flight 1–3 h late: 79 % → 51 %", (712, 380), None)],
 "06_spaghetti_months": [("label", "July: +32 points by the 7th flight", (700, 190), (995, 224)),
                         ("label", "February: only +12", (560, 470), (685, 437))],
 "07_propagation": [("box", "t0"), ("box", "t1"), ("box", (779, 130, 84, 36)), ("box", (1123, 130, 84, 36)),
                    ("label", "landed 15–29 min late, <30 min ground time: 98 % late", (60, 70), (153, 130)),
                    ("label", "same delay, 90–119 min: 15 %", (300, 300), (497, 166)),
                    ("label", "99 % of the delay passed on", (730, 300), (821, 166)), ("label", "20 %", (1220, 300), (1165, 166))],
 "08_hour_day": [("box", "t0"), ("label", "Friday 20:00: 35.1 % left 15+ min late", (840, 255), (1065, 293)),
                 ("box", (380, 154, 46, 13)), ("label", "06:00 is the lightest column: 7.7 %", (436, 122), (403, 154))],
 "09_hour_airline": [("box", "t0"), ("box", "t1"), ("label", "Southwest: 4.7 % at 06:00", (180, 420), (380, 460)),
                     ("label", "45.1 % at 22:00", (1000, 420), (1136, 460))],
 "10_map": [("ellipse", "t0"), ("label", "BWI: 28.6 %, the worst of the 40", (830, 250), (805, 300)),
            ("ellipse", "t1"), ("label", "HNL: 13.7 %, the best", (285, 600), (265, 585)),
            ("ellipse", "t2"), ("label", "DFW: 27.5 % on 313,582 flights", (300, 400), (430, 455))],
 "11_calendar_all": [("box", "t0"), ("label", "19 July: 16.5 % of all flights cancelled", (600, 120), (702, 233)),
                     ("box", "t1"), ("label", "15 January: 15.9 %", (130, 200), (115, 160))],
 "12_calendar_delta": [("box", (689, 233, 26, 92)), ("label", "Delta, 19–22 July: 38–47 % cancelled (median day 0.03 %)", (420, 330), (702, 325))],
}

for png in sorted(RAW.glob("*.png")):
    fid = png.stem; im = Image.open(png).convert("RGB"); d = ImageDraw.Draw(im)
    for item in MANUAL.get(fid, []):
        kind = item[0]
        if kind == "label": label(d, item[1], *item[2], to=item[3])
        else:
            geo = item[1]; geo = tgt(fid, int(geo[1:])) if isinstance(geo, str) else geo
            shape(d, kind, *geo)
    im.save(OUT / f"{fid}.png", optimize=False)
    print("annotated", fid)
