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

SPEC = {f["id"]: f for f in json.loads((ROOT / "docs/img/figures.json").read_text())}

for png in sorted(RAW.glob("*.png")):
    fid = png.stem; im = Image.open(png).convert("RGB"); d = ImageDraw.Draw(im)
    f = SPEC.get(fid, {}); tg = T.get(fid, {}).get("targets", [])
    for i, t in enumerate(tg):
        if t and t.get("shape", "none") != "none": shape(d, t["shape"], *tgt(fid, i))
    for text, i, dx, dy in f.get("labels", []):
        t = tg[i]; cx, cy = t["x"] + t["w"] / 2, t["y"] + t["h"] / 2
        W, H = im.width / S, im.height / S; tw = d.textlength(text, font=FONT) / S + 12
        lx = min(max(4, cx + dx), W - tw - 4); ly = min(max(4, cy + dy), H - 30)
        ty = t["y"] - 3 if ly < cy else t["y"] + t["h"] + 3
        label(d, text, lx, ly, to=(cx, ty))
    im.save(OUT / f"{fid}.png", optimize=False)
    print("annotated", fid)
