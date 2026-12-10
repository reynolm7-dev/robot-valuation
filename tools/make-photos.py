"""Makes the site's photo library from tools/photos.json: downloads each file from Wikimedia Commons, tones it black
and white like the home page hero, crops it around its focus point, and writes
  site/img/photo/<slug>.jpg       1920 px wide (wide) or 1200 px wide (tall)
  site/img/photo/<slug>-960.jpg   for phones
  site/img/photo/credits.js       author, licence and source of every photo, for the pages and the brand kit
Downloads are kept in tools/.photo-cache/ (not committed), so re-running only re-tones.
Run from the repo root: python3 tools/make-photos.py"""
import hashlib, json, os, subprocess, time, urllib.parse
from PIL import Image, ImageFilter, ImageOps

UA = "AssaySiteAssets/1.0 (static website asset script)"
CACHE, OUT = "tools/.photo-cache", "site/img/photo"
SHAPES = {"wide": (3, 2, 1920), "tall": (4, 5, 1200)}


def curl(url, dest=None):
    """curl, because it goes through the network proxy. Retries politely when Commons asks us to slow down."""
    for attempt in range(6):
        args = ["curl", "-s", "-L", "-A", UA, "-w", "%{http_code}", url] + (["-o", dest] if dest else [])
        res = subprocess.run(args, capture_output=True)
        out = res.stdout.decode("utf-8", "replace")
        code, body = out[-3:], out[:-3]
        if code == "200":
            return body
        if dest and os.path.exists(dest):
            os.remove(dest)
        time.sleep(6 * (attempt + 1))
    raise RuntimeError(f"could not fetch {url} ({code})")


def meta(name):
    """Author, licence and page from the Commons API, cached. Falls back to the uploader when no author is given."""
    os.makedirs(CACHE, exist_ok=True)
    cached = os.path.join(CACHE, hashlib.md5(name.encode()).hexdigest() + ".json")
    if os.path.exists(cached):
        return json.load(open(cached))
    q = urllib.parse.urlencode({"action": "query", "format": "json", "prop": "imageinfo", "iiprop": "extmetadata|size|user",
                                "titles": "File:" + name})
    page = next(iter(json.loads(curl("https://commons.wikimedia.org/w/api.php?" + q))["query"]["pages"].values()))
    ii, m = page["imageinfo"][0], page["imageinfo"][0]["extmetadata"]
    strip = lambda s: __import__("re").sub(r"<[^>]+>", "", s or "").split("\n")[0].strip()
    info = {"author": strip(m.get("Artist", {}).get("value")) or ii.get("user") or "Unknown", "license": m.get("LicenseShortName", {}).get("value", ""),
            "licenseUrl": m.get("LicenseUrl", {}).get("value", ""), "width": ii["width"],
            "source": "https://commons.wikimedia.org/wiki/File:" + urllib.parse.quote(name.replace(" ", "_"))}
    json.dump(info, open(cached, "w"))
    time.sleep(1.5)
    return info


def download(name, width):
    """A 1920 px thumbnail from upload.wikimedia.org (or the original if it's smaller), cached."""
    os.makedirs(CACHE, exist_ok=True)
    dest = os.path.join(CACHE, hashlib.md5(name.encode()).hexdigest() + ".jpg")
    if os.path.exists(dest):
        return dest
    u = name.replace(" ", "_"); h = hashlib.md5(u.encode()).hexdigest(); q = urllib.parse.quote(u)
    base = f"https://upload.wikimedia.org/wikipedia/commons/{h[0]}/{h[:2]}/{q}"
    # Commons limits downloads of originals harder than thumbnails, so take the largest standard thumbnail
    step = next((s for s in (1920, 1280) if width > s), None)
    url = f"https://upload.wikimedia.org/wikipedia/commons/thumb/{h[0]}/{h[:2]}/{q}/{step}px-{q}" if step else base
    curl(url, dest)
    return dest


def tone(im):
    """The hero's treatment: black and white, deep blacks, bright metal, a little grain-free sharpening."""
    g = ImageOps.grayscale(ImageOps.exif_transpose(im))
    g = ImageOps.autocontrast(g, cutoff=(1.5, 0.5))
    curve = [round(255 * ((i / 255) ** 1.18)) for i in range(256)]                       # pull the mid-tones down
    curve = [round(255 / (1 + 2.718 ** (-7 * (v / 255 - 0.52)))) for v in curve]          # S-curve for contrast
    lo, hi = curve[0], curve[-1]
    g = g.point([round((v - lo) * 255 / (hi - lo)) for v in curve])
    return g.filter(ImageFilter.UnsharpMask(radius=1.2, percent=60, threshold=2))


def blur(im, boxes):
    """Blurs parts of a photo that shouldn't be readable, such as names on a label. Boxes are 0 to 1 of the crop."""
    for x0, y0, x1, y1 in boxes or []:
        w, h = im.size
        box = (round(x0 * w), round(y0 * h), round(x1 * w), round(y1 * h))
        im.paste(im.crop(box).filter(ImageFilter.GaussianBlur(max(8, w // 120))), box)
    return im


def save(im, path, limit_kb):
    """Progressive JPEG, stepping the quality down until it's under the size limit."""
    while True:
        for q in (80, 76, 72, 68, 64, 60):
            im.save(path, quality=q, optimize=True, progressive=True)
            if os.path.getsize(path) <= limit_kb * 1024:
                return im.size
        im = im.resize((round(im.width * .85), round(im.height * .85)), Image.LANCZOS)   # very busy photos: smaller too


def crop(im, shape, focus):
    rw, rh, _ = SHAPES[shape]
    w, h = im.size
    cw, ch = (w, round(w * rh / rw)) if w * rh / rw <= h else (round(h * rw / rh), h)
    x = min(max(0, round(focus[0] * w - cw / 2)), w - cw)
    y = min(max(0, round(focus[1] * h - ch / 2)), h - ch)
    return im.crop((x, y, x + cw, y + ch))


def main():
    os.makedirs(OUT, exist_ok=True)
    spec = json.load(open("tools/photos.json"))["photos"]
    credits = []
    for p in spec:
        info = meta(p["file"])
        src = download(p["file"], info["width"])
        im = blur(crop(tone(Image.open(src)), p["shape"], p["focus"]), p.get("blur"))
        full = SHAPES[p["shape"]][2]
        for suffix, width in (("", full), ("-960", 960)):
            out = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS) if im.width > width else im
            size = save(out, f"{OUT}/{p['slug']}{suffix}.jpg", 450 if suffix == "" else 160)
            if suffix == "":
                fw, fh = size
        credits.append({"slug": p["slug"], "src": f"img/photo/{p['slug']}.jpg", "small": f"img/photo/{p['slug']}-960.jpg",
                        "w": fw, "h": fh, "shape": p["shape"],
                        "alt": p["alt"], "use": p["use"], "author": info["author"], "license": info["license"],
                        "licenseUrl": info["licenseUrl"], "source": info["source"], "changes": "toned black and white, cropped" + (" and a label blurred" if p.get("blur") else "") + " by Halberd"})
        print(p["slug"], info["license"], info["author"][:40], os.path.getsize(f"{OUT}/{p['slug']}.jpg") // 1024, "KB")
    with open(f"{OUT}/credits.js", "w") as f:
        f.write("/* Generated by tools/make-photos.py from tools/photos.json. Do not edit by hand.\n"
                "   Every photo is openly licensed; the licences require the author, licence, source and our changes. */\n")
        f.write("window.ASSAY_PHOTOS = " + json.dumps(credits, ensure_ascii=False, indent=1) + ";\n")


main()
