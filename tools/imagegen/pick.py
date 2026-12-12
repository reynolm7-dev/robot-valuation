"""Copies a chosen Gemini candidate into the site, toned to match Halberd's photos.
  python3 tools/imagegen/pick.py hero-hall 2        tools/imagegen/out/hero-hall-2.png -> site/img/gen/hero-hall.jpg
Writes <id>.jpg (1920 px wide, or 1200 for tall shapes) and <id>-960.jpg for phones, and records the asset in
site/img/gen/manifest.json (what it's for, that it's AI-generated, which model, the date), so the brand kit and pages
can say where each image came from. Refuses private assets: those never go in this public repo."""
import json, os, sys, datetime
from PIL import Image, ImageEnhance, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "..", "site", "img", "gen")


def tone(img, kind):
    """warm-mono: mostly grey with a little of the original colour left, lifted shadows and a slight brass warmth."""
    img = img.convert("RGB")
    if kind == "warm-mono":
        grey = ImageOps.grayscale(img).convert("RGB")
        img = Image.blend(grey, img, 0.35)
        r, g, b = img.split()
        r = r.point(lambda v: min(255, int(v * 1.03 + 2)))
        b = b.point(lambda v: int(v * 0.95))
        img = Image.merge("RGB", (r, g, b))
        img = img.point(lambda v: int(14 + v * (241 / 255)))      # no pure black: keeps detail on charcoal pages
        img = ImageEnhance.Contrast(img).enhance(1.05)
    return img


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    aid, k = sys.argv[1], sys.argv[2]
    lib = json.load(open(os.path.join(HERE, "prompts.json")))
    a = next((x for x in lib["assets"] if x["id"] == aid), None)
    if not a:
        sys.exit(f"Unknown asset {aid}")
    if not a["public"]:
        sys.exit(f"{aid} is private: it stays in tools/imagegen/private/ and is never copied into the public site.")
    src = os.path.join(HERE, "out", f"{aid}-{k}.png")
    img = tone(Image.open(src), a.get("tone", "warm-mono"))
    os.makedirs(OUT, exist_ok=True)
    w, h = img.size
    full = 1200 if h > w else 1920
    for width, suffix in ((full, ""), (960, "-960")):
        img.resize((width, round(h * width / w)), Image.LANCZOS).save(os.path.join(OUT, f"{aid}{suffix}.jpg"), quality=84, optimize=True, progressive=True)
    path = os.path.join(OUT, "manifest.json")
    man = json.load(open(path)) if os.path.exists(path) else {"_about": "Images made with an AI image model from tools/imagegen/prompts.json. They are illustrations, not photos of a customer's factory."}
    man[aid] = {"use": a["use"], "made": "AI-generated", "model": os.environ.get("GEMINI_IMAGE_MODEL", "gemini-2.5-flash-image"), "date": datetime.date.today().isoformat(), "candidate": int(k)}
    json.dump(man, open(path, "w"), indent=2)
    print(f"site/img/gen/{aid}.jpg and {aid}-960.jpg")


main()
