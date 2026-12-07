"""Prepares a listing's photos for the shop, from the seller's originals.

  python3 tools/make-listing-photos.py AS-0007

Reads    listing-photos/AS-0007/            the seller's originals, as sent (not committed: they can hold GPS data)
         listing-photos/AS-0007/photos.json the order, captions and any per-photo settings (written on the first run)
Writes   marketplace/site/photos/AS-0007/<name>.jpg      corrected photo, 4:3, 1600 x 1200, under 400 KB, no EXIF or GPS
         marketplace/site/photos/AS-0007/<name>-card.jpg only with "card": the shop card, framed on the robot, background toned
         listing-photos/AS-0007/review/      original, corrected and card side by side: look at every one before publishing
         listing-photos/AS-0007/listing.js   the photos: [...] lines to paste into marketplace/site/assets/listings.js

What it changes, and only this: the photo is turned upright, levelled ("rotate"), cropped to 4:3 ("crop"), and its
brightness, contrast and colour cast are corrected for the whole photo at once. Nothing is painted, retouched, sharpened
locally or generated: scratches, wear and labels stay exactly as photographed. The optional card image frames the
robot and softens everything around it: a slight blur, nearly black and white, darkened towards the site's graphite.
The robot's own pixels are unchanged and nothing is removed. rembg (which runs on this computer) finds the robot;
the gallery always shows the full photo.

photos.json is a list in display order. The first is the card photo. Every key except "file" is optional:
  [{ "file": "IMG_2041.jpg", "name": "arm", "caption": "Full arm", "alt": "UR10e arm on a test stand",
     "rotate": -1.5,                 degrees, positive turns anticlockwise; "auto" uses the suggestion printed on each run
     "crop": [0.05, 0, 0.95, 1],     the part to keep, 0 to 1 across and down; widened or trimmed to 4:3 around its centre
     "tone": true,                   false keeps the original brightness and colour
     "blur": [[0.8, 0, 1, 0.4]],     parts to blur, 0 to 1 of the levelled photo: people, names, customer branding. Never the robot
     "card": true }]                 the card image; only for the first photo, and only when the whole robot is in frame

Needs Pillow, numpy and scipy; the card image also needs rembg (pip install "rembg[cpu]"), which downloads its model (about 200 MB) once."""
import json, os, sys
import numpy as np
from scipy import ndimage
from PIL import Image, ImageCms, ImageDraw, ImageFilter, ImageFont, ImageOps

SRC_ROOT, OUT_ROOT = "listing-photos", "marketplace/site/photos"
SIZE, LIMIT_KB = (1600, 1200), 400
TYPES = (".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff")
SRGB = ImageCms.createProfile("sRGB")


def load(path):
    """Upright, in sRGB, with every piece of metadata (EXIF, GPS, camera serial) left behind."""
    im = Image.open(path)
    im = ImageOps.exif_transpose(im)
    icc = im.info.get("icc_profile")
    if im.mode in ("RGBA", "LA", "PA") or (im.mode == "P" and "transparency" in im.info):
        im = im.convert("RGBA")
        flat = Image.new("RGB", im.size, (255, 255, 255))           # a transparent PNG goes on white, not black
        flat.paste(im, mask=im.getchannel("A"))
        im = flat
    if im.mode != "RGB":
        im = im.convert("RGB")
    if icc:
        try:
            src = ImageCms.ImageCmsProfile(__import__("io").BytesIO(icc))
            im = ImageCms.profileToProfile(im, src, SRGB, outputMode="RGB")
        except (ImageCms.PyCMSError, OSError):
            pass
    clean = Image.new("RGB", im.size)
    clean.paste(im.convert("RGB"))                                   # a new image: nothing from the file's metadata comes along
    return clean


def suggest_level(im):
    """The small rotation that would make the photo's strongest straight edges vertical or horizontal, in degrees.
    Only a suggestion: it's applied when photos.json says "rotate": "auto"."""
    g = ImageOps.grayscale(im.resize((640, round(640 * im.height / im.width)), Image.LANCZOS)).filter(ImageFilter.GaussianBlur(1))
    w, h = g.size
    m = 0.12                                                          # ignore the borders, where rotation leaves corners
    def score(deg):
        a = np.asarray(g.rotate(deg, resample=Image.BILINEAR), dtype=np.float32)[round(h * m):round(h * (1 - m)), round(w * m):round(w * (1 - m))]
        gx, gy = np.abs(a[:, 2:] - a[:, :-2]), np.abs(a[2:, :] - a[:-2, :])
        cols, rows = gx.sum(axis=0), gy.sum(axis=1)                   # straight edges line up into sharp peaks
        return float(cols.var() / cols.mean() ** 2 + rows.var() / rows.mean() ** 2)   # peakiness, whatever the contrast
    steps = np.arange(-6, 6.01, 0.25)
    scores = np.array([score(d) for d in steps])
    best = float(steps[scores.argmax()])
    if scores.max() < scores[len(steps) // 2] * 1.03:                 # no clearly better angle: leave it
        return 0.0
    return round(best, 2) if abs(best) >= 0.5 else 0.0


def level(im, deg):
    """Rotates, then crops to the largest rectangle with no empty corners."""
    if not deg:
        return im
    w, h = im.size
    r = im.rotate(deg, resample=Image.BICUBIC, expand=False)
    a = abs(np.radians(deg))
    s, c = np.sin(a), np.cos(a)
    # largest axis-aligned rectangle of the same shape inside the rotated frame
    k = min(w / (w * c + h * s), h / (w * s + h * c))
    cw, ch = round(w * k), round(h * k)
    x, y = (w - cw) // 2, (h - ch) // 2
    return r.crop((x, y, x + cw, y + ch))


def crop43(im, box=None):
    """Crops to 4:3: around the given box (fractions), or the centre. Never pads with anything that wasn't there."""
    w, h = im.size
    x0, y0, x1, y1 = [round(v * d) for v, d in zip(box or (0, 0, 1, 1), (w, h, w, h))]
    cx, cy, bw, bh = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0
    if bw / bh > 4 / 3:
        bh = bw * 3 / 4
    else:
        bw = bh * 4 / 3
    if bw > w:
        bw, bh = w, w * 3 / 4
    if bh > h:
        bw, bh = h * 4 / 3, h
    x = min(max(0, cx - bw / 2), w - bw)
    y = min(max(0, cy - bh / 2), h - bh)
    return im.crop((round(x), round(y), round(x + bw), round(y + bh)))


def tone(im):
    """Global corrections only, with limits so a photo is never pushed far from what the camera saw:
    a black and white point (the same stretch on all three channels, so colours don't shift),
    a gentle brightness lift for dark photos, and a cap of 12% on the colour-cast correction."""
    a = np.asarray(im, dtype=np.float32)
    lum = a @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    lo, hi = np.percentile(lum, 0.5), np.percentile(lum, 99.7)
    lo, hi = min(lo, 40.0), max(hi, 200.0)                            # never stretch more than ~1.6x
    a = (a - lo) * 255.0 / (hi - lo)
    # colour cast: grey-world on the mid-tones (bright enough to read, not blown out), each channel moved by 12% at most
    lum = a @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    mid = (lum > 40) & (lum < 220)
    if mid.sum() > 1000:
        means = a[mid].mean(axis=0)
        gain = np.clip(means.mean() / np.maximum(means, 1), 0.88, 1.12)
        a = a * gain
    # brightness: lift a dark photo's mid-tones (gamma no lower than 0.8); never darken
    a = np.clip(a, 0, 255)
    m = float((a @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)).mean()) / 255
    if m < 0.42:
        gamma = max(0.8, np.log(0.45) / np.log(max(m, 0.05)))
        a = 255.0 * (a / 255.0) ** gamma
    return Image.fromarray(np.clip(a + 0.5, 0, 255).astype(np.uint8))


def save(im, path):
    """Progressive JPEG under the size limit, saved with no EXIF, GPS or comments."""
    for q in (82, 78, 74, 70, 66, 62):
        im.save(path, "JPEG", quality=q, optimize=True, progressive=True)
        if os.path.getsize(path) <= LIMIT_KB * 1024:
            return q
    return q


_session = None

# The card's background: kept sharp, almost black and white, and pulled towards the site's graphite, so every
# card in the shop looks like one family while the robot stays in its true colours. The background is not blurred.
SATURATION, GRAPHITE, MIX = 0.15, (18, 19, 20), 0.45


def card(im):
    """The shop card: the photo framed 4:3 around the robot, with the background toned to the site. The robot's own pixels
    are copied unchanged and nothing is removed or added. Returns (card image, share of the frame the robot fills, warnings)."""
    global _session
    try:
        from rembg import new_session, remove
    except ImportError:
        sys.exit('The card image needs rembg: pip install "rembg[cpu]" (or remove "card" from photos.json).')
    _session = _session or new_session("birefnet-general-lite")      # finds the robot; nothing from it is cut out
    raw = np.asarray(remove(im, session=_session, only_mask=True), dtype=np.float32) / 255.0
    # Where is the robot? Keep the main shapes, drop specks, fill small gaps, so no part of the robot gets toned.
    solid = raw > 0.35
    lab, n = ndimage.label(solid)
    if n:
        sizes = ndimage.sum(solid, lab, range(1, n + 1))
        solid = np.isin(lab, 1 + np.nonzero(sizes >= sizes.max() * 0.02)[0])
    holes, n = ndimage.label(ndimage.binary_fill_holes(solid) & ~solid)
    if n:
        sizes = ndimage.sum(holes > 0, holes, range(1, n + 1))
        solid |= np.isin(holes, 1 + np.nonzero(sizes < solid.size * 0.004)[0])
    solid = ndimage.binary_dilation(solid, iterations=1)               # a 1 px margin: the robot's edge keeps its colour
    alpha = ndimage.gaussian_filter(solid.astype(np.float32), 1.0)    # with no halo of untoned background around it
    alpha[ndimage.binary_erosion(solid, iterations=2)] = 1.0
    warn, share = [], float(solid.mean())
    ys, xs = np.nonzero(solid)
    if share < 0.03 or not len(xs):
        return None, share, ["couldn't find the robot in the photo: use the full photo for the card"]
    h, w = alpha.shape
    if xs.min() <= 2 or ys.min() <= 2 or xs.max() >= w - 3:
        warn.append("the robot touches the edge of the photo, so part of it may be out of frame: check the review sheet")
    if share > 0.85:
        warn.append("the robot seems to fill the whole photo: check that the background is the part that's toned")
    bg = np.asarray(im, dtype=np.float32)
    grey = bg @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    bg = grey[..., None] + (bg - grey[..., None]) * SATURATION
    bg = bg * (1 - MIX) + np.array(GRAPHITE, dtype=np.float32) * MIX
    fg = np.asarray(im, dtype=np.float32)
    out = Image.fromarray(np.clip(fg * alpha[..., None] + bg * (1 - alpha[..., None]) + 0.5, 0, 255).astype(np.uint8))
    # frame: the robot with a margin, more at the top for the card's label, kept inside the photo
    x0, y0, x1, y1 = xs.min(), ys.min(), xs.max(), ys.max()
    bw, bh = x1 - x0, y1 - y0
    box = ((x0 - bw * 0.10) / w, (y0 - bh * 0.24) / h, (x1 + bw * 0.10) / w, (y1 + bh * 0.08) / h)
    return crop43(out, box), share, warn


def fit(im):
    if im.width > SIZE[0]:
        im = im.resize(SIZE, Image.LANCZOS)
    return im


def review(path, panels, labels):
    """One sheet per photo: what the seller sent, what we publish, and the card if there is one."""
    h = 420
    ims = [p.resize((round(p.width * h / p.height), h), Image.LANCZOS) for p in panels]
    sheet = Image.new("RGB", (sum(i.width for i in ims) + 24 * (len(ims) + 1), h + 64), (255, 255, 255))
    d, x = ImageDraw.Draw(sheet), 24
    font = ImageFont.load_default(size=18)
    for im, label in zip(ims, labels):
        sheet.paste(im, (x, 48))
        d.text((x, 14), label, fill=(0, 0, 0), font=font)
        x += im.width + 24
    sheet.save(path, quality=85)


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__.split("\n\n")[0])
    lid = sys.argv[1].strip().upper()
    src, out = os.path.join(SRC_ROOT, lid), os.path.join(OUT_ROOT, lid)
    if not os.path.isdir(src):
        sys.exit(f"No folder {src}/. Put the seller's original photos there first.")
    files = sorted(f for f in os.listdir(src) if f.lower().endswith(TYPES))
    spec_path = os.path.join(src, "photos.json")
    if os.path.exists(spec_path):
        spec = json.load(open(spec_path))
    else:
        names = ["arm", "controller", "plate"]
        spec = [{"file": f, "name": names[i] if i < 3 else os.path.splitext(f)[0].lower(), "caption": "", "alt": "",
                 "rotate": 0, **({"card": False} if i == 0 else {})} for i, f in enumerate(files)]
        json.dump(spec, open(spec_path, "w"), indent=2)
        print(f"Wrote {spec_path}: check the order (full arm, controller with pendant, data plate), add captions and alt text, then run again.")
    os.makedirs(out, exist_ok=True)
    os.makedirs(os.path.join(src, "review"), exist_ok=True)
    lines, problems = [], 0
    for i, p in enumerate(spec):
        fp = os.path.join(src, p["file"])
        if not os.path.exists(fp):
            print(f"  {p['file']}: not found in {src}/"); problems += 1; continue
        name = p.get("name") or os.path.splitext(p["file"])[0].lower()
        orig = load(fp)
        hint = suggest_level(orig)
        rot = hint if p.get("rotate") == "auto" else float(p.get("rotate") or 0)
        whole = level(orig, rot).copy()                                 # never edit the original: the review sheet shows it as sent
        for x0, y0, x1, y1 in p.get("blur") or []:                      # bystanders, names, customer branding: never the robot
            box = (round(x0 * whole.width), round(y0 * whole.height), round(x1 * whole.width), round(y1 * whole.height))
            whole.paste(whole.crop(box).filter(ImageFilter.GaussianBlur(max(10, whole.width // 80))), box)
        if p.get("tone", True):
            whole = tone(whole)
        im = fit(crop43(whole, p.get("crop")))
        q = save(im, os.path.join(out, name + ".jpg"))
        notes = [f"{im.width}x{im.height}", f"q{q}", f"{os.path.getsize(os.path.join(out, name + '.jpg')) // 1024} KB"]
        if rot:
            notes.append(f"levelled {rot:+.1f} deg")
        if p.get("blur"):
            notes.append(f"{len(p['blur'])} area(s) blurred")
        elif hint:
            notes.append(f"may be {-hint:+.1f} deg off level (check: perspective can fool this); to level it, set \"rotate\": {hint}")
        if orig.height > orig.width and not p.get("crop"):
            notes.append("portrait photo: the 4:3 crop keeps only the middle band; ask for a landscape photo, or set \"crop\""); problems += 1
        if im.width < SIZE[0]:
            notes.append("below 1600 px wide: ask for the full-size original"); problems += 1
        shop, panels, labels = None, [orig, im], ["Original (as sent)", "Published"]
        if p.get("card"):
            if i:
                notes.append("card is only used on the first photo: skipped")
            else:
                c, share, warn = card(whole)                   # from the uncropped photo, so the whole robot can be framed
                if c:
                    shop = fit(c.resize((SIZE[0], SIZE[1]), Image.LANCZOS) if c.width > SIZE[0] else c)
                    save(shop, os.path.join(out, name + "-card.jpg"))
                    panels.append(shop); labels.append("Card (background toned)")
                    notes.append(f"card made, robot fills {share:.0%} of the photo")
                for w_ in warn:
                    notes.append(w_); problems += 1
        review(os.path.join(src, "review", name + ".jpg"), panels, labels)
        if not p.get("alt"):
            notes.append("no alt text yet"); problems += 1
        print(f"  {name}: " + ", ".join(notes))
        entry = {"src": f"photos/{lid}/{name}.jpg"}
        if shop:
            entry["card"] = f"photos/{lid}/{name}-card.jpg"
        entry.update({"alt": p.get("alt", ""), "caption": p.get("caption", "")})
        lines.append("      " + json.dumps(entry, ensure_ascii=False))
    snippet = "    photos: [\n" + ",\n".join(lines) + "\n    ],\n"
    open(os.path.join(src, "listing.js"), "w").write(snippet)
    print(f"\nPhotos in {out}/. Look at every sheet in {src}/review/ before publishing.")
    print(f"Paste into {lid} in marketplace/site/assets/listings.js (also saved as {src}/listing.js):\n\n{snippet}")
    if problems:
        print(f"{problems} thing(s) to check above.")


main()
