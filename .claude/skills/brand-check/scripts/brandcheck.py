#!/usr/bin/env python3
"""brand-check helper: start a kit, read a website's colours and fonts, measure image palettes,
compare an asset's colours with the kit, approve a kit, and score a check.

Standard library only, except `colors` and `compare`, which need Pillow. The first time they run, Pillow is
installed into a private environment in the skill's own folder (.venv) and the command runs again there.
"""
import argparse
import datetime
import json
import math
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.error
import urllib.request
from pathlib import Path

SKILL = Path(__file__).resolve().parent.parent
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp"}
CATEGORY_WEIGHTS = {"color": 25, "typography": 20, "layout": 20, "imagery": 20, "copy": 15}
BANDS = [(85, "On brand"), (70, "Close"), (50, "Drifting"), (0, "Off brand")]


def today() -> str:
    return datetime.date.today().isoformat()


def stop(msg: str) -> None:
    print(f"brandcheck: {msg}", file=sys.stderr)
    sys.exit(1)


# ---------------------------------------------------------------- colour maths

def hex_to_rgb(h: str) -> tuple:
    h = h.strip().lstrip("#")
    if len(h) in (3, 4):
        h = "".join(c * 2 for c in h[:3])
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def rgb_to_hex(rgb) -> str:
    return "#{:02X}{:02X}{:02X}".format(*[max(0, min(255, int(round(v)))) for v in rgb[:3]])


def rgb_to_lab(rgb) -> tuple:
    def lin(c):
        c = c / 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    r, g, b = (lin(v) for v in rgb[:3])
    x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047
    y = (r * 0.2126 + g * 0.7152 + b * 0.0722)
    z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883

    def f(t):
        return t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116
    fx, fy, fz = f(x), f(y), f(z)
    return 116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)


def delta_e(c1, c2) -> float:
    """CIEDE2000 between two RGB tuples."""
    L1, a1, b1 = rgb_to_lab(c1)
    L2, a2, b2 = rgb_to_lab(c2)
    C1, C2 = math.hypot(a1, b1), math.hypot(a2, b2)
    Cm = (C1 + C2) / 2
    G = 0.5 * (1 - math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)))
    a1p, a2p = (1 + G) * a1, (1 + G) * a2
    C1p, C2p = math.hypot(a1p, b1), math.hypot(a2p, b2)
    h1p = math.degrees(math.atan2(b1, a1p)) % 360
    h2p = math.degrees(math.atan2(b2, a2p)) % 360
    dLp, dCp = L2 - L1, C2p - C1p
    if C1p * C2p == 0:
        dhp = 0
    elif abs(h2p - h1p) <= 180:
        dhp = h2p - h1p
    elif h2p - h1p > 180:
        dhp = h2p - h1p - 360
    else:
        dhp = h2p - h1p + 360
    dHp = 2 * math.sqrt(C1p * C2p) * math.sin(math.radians(dhp / 2))
    Lpm, Cpm = (L1 + L2) / 2, (C1p + C2p) / 2
    if C1p * C2p == 0:
        hpm = h1p + h2p
    elif abs(h1p - h2p) <= 180:
        hpm = (h1p + h2p) / 2
    elif h1p + h2p < 360:
        hpm = (h1p + h2p + 360) / 2
    else:
        hpm = (h1p + h2p - 360) / 2
    T = (1 - 0.17 * math.cos(math.radians(hpm - 30)) + 0.24 * math.cos(math.radians(2 * hpm))
         + 0.32 * math.cos(math.radians(3 * hpm + 6)) - 0.20 * math.cos(math.radians(4 * hpm - 63)))
    dtheta = 30 * math.exp(-(((hpm - 275) / 25) ** 2))
    Rc = 2 * math.sqrt(Cpm ** 7 / (Cpm ** 7 + 25 ** 7))
    Sl = 1 + (0.015 * (Lpm - 50) ** 2) / math.sqrt(20 + (Lpm - 50) ** 2)
    Sc = 1 + 0.045 * Cpm
    Sh = 1 + 0.015 * Cpm * T
    Rt = -math.sin(math.radians(2 * dtheta)) * Rc
    return math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh))


# ---------------------------------------------------------------- Pillow, installed on first use

def in_own_env() -> bool:
    """Is this Python the one in the skill's own environment? By its prefix: an environment's python is a link to the
    computer's own, so the two resolve to the same file."""
    return Path(sys.prefix).resolve() == (SKILL / ".venv").resolve()


def need_pillow():
    try:
        from PIL import Image  # noqa: F401
        return
    except ImportError:
        pass
    venv_py = SKILL / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if in_own_env():
        stop("Pillow is missing from the skill's environment and could not be imported")
    if not venv_py.exists():
        print("Installing Pillow (reads colours out of images) into the skill's own folder, once.", file=sys.stderr)
        subprocess.run([sys.executable, "-m", "venv", str(SKILL / ".venv")], check=True)
    if subprocess.run([str(venv_py), "-c", "import PIL"], capture_output=True).returncode != 0:
        subprocess.run([str(venv_py), "-m", "pip", "install", "--quiet", "pillow"], check=True)
    os.execv(str(venv_py), [str(venv_py), __file__] + sys.argv[1:])


def palette(path: Path, n: int = 10) -> list:
    """Dominant colours of one image as [(rgb, share)], biggest first."""
    from PIL import Image
    im = Image.open(path)
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
        bg.alpha_composite(im)
        im = bg
    im = im.convert("RGB")
    im.thumbnail((480, 480), Image.Resampling.NEAREST)   # nearest keeps flat colours exact, so a small accent is not blended away
    q = im.quantize(colors=n, method=Image.Quantize.MEDIANCUT)
    pal = q.getpalette()
    counts = sorted(q.getcolors(), reverse=True)
    total = sum(c for c, _ in counts)
    out = []
    for c, idx in counts:
        out.append((tuple(pal[idx * 3: idx * 3 + 3]), c / total))
    return merge(out)


def merge(colours: list, within: float = 2.5) -> list:
    """Folds colours closer than `within` ΔE into the bigger one."""
    kept = []
    for rgb, share in sorted(colours, key=lambda x: -x[1]):
        for k in kept:
            if delta_e(rgb, k[0]) < within:
                k[1] += share
                break
        else:
            kept.append([rgb, share])
    return [(tuple(k[0]), k[1]) for k in sorted(kept, key=lambda x: -x[1])]


def images_in(paths) -> list:
    found = []
    for p in paths:
        p = Path(p)
        if p.is_dir():
            found += sorted(x for x in p.rglob("*") if x.suffix.lower() in IMAGE_EXT)
        elif p.suffix.lower() in IMAGE_EXT:
            found.append(p)
    if not found:
        stop("no images found (PNG, JPG, WebP, GIF, BMP)")
    return found


# ---------------------------------------------------------------- commands

# ---------------------------------------------------------------- the kit: DTCG token files
#
# Tokens are written in the Design Tokens format (W3C DTCG, Format Module 2025.10,
# https://www.designtokens.org/tr/2025.10/format/), split the way the Agentic Brand System splits them:
# tokens/color.tokens.json, tokens/type.tokens.json, tokens/layout.tokens.json, and tokens/tokens.css built from
# them. The brand's own notes on a token (role, source, confidence, share) sit in $extensions > brand.

THINGS = ["color", "type", "layout"]
CONFIDENCE = ("stated", "observed", "inferred", "gap")
TYPES = {"color", "dimension", "fontFamily", "fontWeight", "number", "typography", "duration"}

BRAND_SKELETON = """# {name}

One line on what the brand is and who it is for.

## Rules

<!-- Eight to twelve. Each: **R1 · The rule.** must|should / Why: ... / Check: measured|judged; what passing looks like. -->

## Layout

<!-- What the tokens cannot hold: alignment, density, type on images, logo place, formats. One line each, with its source. -->

## Imagery

<!-- Three to six descriptors of the photography or illustration, each with the images that show it. -->

## Voice

## Gaps
"""


def token_files(kit: Path) -> dict:
    return {t: kit / "tokens" / f"{t}.tokens.json" for t in THINGS}


def read_tokens(kit: Path) -> dict:
    out = {}
    for thing, f in token_files(kit).items():
        if f.exists():
            try:
                out[thing] = json.loads(f.read_text())
            except json.JSONDecodeError as e:
                stop(f"{f} is not valid JSON: {e}")
        else:
            out[thing] = {}
    return out


def walk(group: dict, path=(), kind=None):
    """Yields (path, token) for every token in a DTCG group; $type is inherited from groups."""
    kind = group.get("$type", kind)
    for k, v in group.items():
        if k.startswith("$") or not isinstance(v, dict):
            continue
        if "$value" in v:
            yield path + (k,), dict(v, **({"$type": v.get("$type", kind)}))
        else:
            yield from walk(v, path + (k,), kind)


def all_tokens(kit: Path) -> list:
    return [(thing, p, t) for thing, data in read_tokens(kit).items() for p, t in walk(data)]


def ours(token: dict) -> dict:
    return (token.get("$extensions") or {}).get("brand") or {}


def color_hex(value) -> str | None:
    if isinstance(value, str) and value.startswith("#"):
        return value[:7].upper()
    if isinstance(value, dict):
        if value.get("hex"):
            return value["hex"][:7].upper()
        if value.get("colorSpace") == "srgb" and value.get("components"):
            return rgb_to_hex([c * 255 for c in value["components"]])
    return None


def resolve(value, tokens: dict, trail=()):
    if isinstance(value, str) and value.startswith("{") and value.endswith("}"):
        ref = value[1:-1]
        if ref in trail or ref not in tokens:
            stop(f"alias {value} points nowhere" if ref not in tokens else f"alias loop at {value}")
        return resolve(tokens[ref]["$value"], tokens, trail + (ref,))
    return value


def kit_colours(kit: Path) -> list:
    toks = {".".join(p): t for _, p, t in all_tokens(kit)}
    out = []
    for name, t in toks.items():
        if t.get("$type") == "color":
            h = color_hex(resolve(t["$value"], toks))
            if h:
                out.append((name, hex_to_rgb(h), ours(t)))
    return out


def kit_meta(kit: Path) -> dict:
    f = kit / "kit.json"
    return json.loads(f.read_text()) if f.exists() else {}


def cmd_start(a):
    d = Path(a.folder)
    for sub in ("sources", "checks", "tokens"):
        (d / sub).mkdir(parents=True, exist_ok=True)
    if (d / "kit.json").exists():
        print(f"{d} already has a kit: read its tokens/ and brand.md, and add to them.")
        return
    name = a.name or d.name
    (d / "kit.json").write_text(json.dumps({"brand": d.name, "name": name, "approved": False, "approved_on": None,
                                            "updated": today(), "format": "DTCG 2025.10"}, indent=2) + "\n")
    for thing, f in token_files(d).items():
        f.write_text("{}\n")
    (d / "brand.md").write_text(BRAND_SKELETON.format(name=name))
    (d / "sources.md").write_text(f"# Sources for {name}\n\nOne line each: what it is, where it came from, the date read.\n\n")
    print(f"Made {d}: kit.json, tokens/ (color, type, layout .tokens.json), brand.md, sources.md, sources/, checks/")


# ---------------------------------------------------------------- tokens.css, as the ABS builds it

def css_number(n):
    return str(int(n)) if float(n).is_integer() else f"{n:g}"


def css_dimension(v):
    if isinstance(v, dict):
        return f"{css_number(v['value'])}{v.get('unit', 'px')}"
    return str(v)


GENERIC = {"serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-serif", "ui-sans-serif", "ui-monospace"}
WEIGHTS = {"thin": 100, "extra-light": 200, "light": 300, "normal": 400, "regular": 400, "medium": 500,
           "semi-bold": 600, "bold": 700, "extra-bold": 800, "black": 900}


def css_value(kind, value, token):
    own = ours(token).get("css")
    if isinstance(own, str):
        return own
    if kind == "color":
        h = color_hex(value)
        alpha = value.get("alpha", 1) if isinstance(value, dict) else 1
        if alpha < 1:
            r, g, b = hex_to_rgb(h)
            return f"rgba({r}, {g}, {b}, {alpha:g})"
        return h
    if kind == "dimension":
        return css_dimension(value)
    if kind == "fontFamily":
        names = value if isinstance(value, list) else [value]
        return ", ".join(n if n in GENERIC else f'"{n}"' for n in names)
    if kind == "fontWeight":
        return str(WEIGHTS.get(str(value).lower(), value))
    return str(value)


def build_css(kit: Path) -> str:
    rows = all_tokens(kit)
    toks = {".".join(p): t for _, p, t in rows}
    lines = ["/* Built from the token files in tokens/. Do not edit: change the value in its token file and build again. */", ":root {"]
    seen, group = {}, None
    for thing, path, t in rows:
        if path[0] != group:
            group = path[0]
            lines.append(f"\n  /* {group} */")
        kind = t.get("$type")
        name = "--" + "-".join(path)
        value = resolve(t["$value"], toks)
        if kind == "typography":
            own = ours(t).get("css") if isinstance(ours(t).get("css"), dict) else {}
            size = value.get("fontSize", {})
            px = size.get("value") if isinstance(size, dict) else None
            lh = value.get("lineHeight")
            ls = value.get("letterSpacing")
            pairs = [("size", own.get("size") or (css_dimension(size) if size else None)),
                     ("leading", own.get("leading") or (f"{round(px * lh)}px" if px and isinstance(lh, (int, float)) else None)),
                     ("tracking", own.get("tracking") or (css_dimension(ls) if ls is not None else None))]
            for suffix, v in pairs:
                if v is not None:
                    lines.append(f"  {name}-{suffix}: {v};")
            continue
        if name in seen:
            stop(f"{'.'.join(path)} and {seen[name]} land on one CSS name, {name}")
        seen[name] = ".".join(path)
        lines.append(f"  {name}: {css_value(kind, value, t)};")
    lines.append("}")
    return "\n".join(lines) + "\n"


def normalise(kit: Path) -> int:
    """Fills each sRGB colour's components from its hex, so every colour carries both, as the standard asks."""
    n = 0
    for thing, f in token_files(kit).items():
        if not f.exists():
            continue
        data = json.loads(f.read_text())
        def fix(group, kind=None):
            nonlocal n
            kind = group.get("$type", kind)
            for k, v in group.items():
                if k.startswith("$") or not isinstance(v, dict):
                    continue
                if "$value" in v:
                    if v.get("$type", kind) == "color":
                        val = v["$value"]
                        if isinstance(val, str) and val.startswith("#"):
                            val = {"hex": val}
                        if isinstance(val, dict) and val.get("hex") and not val.get("components"):
                            h = val["hex"].upper()
                            v["$value"] = {"colorSpace": "srgb",
                                           "components": [round(c / 255, 4) for c in hex_to_rgb(h)], "hex": h[:7]}
                            n += 1
                else:
                    fix(v, kind)
        fix(data)
        f.write_text(json.dumps(data, indent=2) + "\n")
    return n


def cmd_build(a):
    kit = Path(a.folder)
    fixed = normalise(kit)
    css = build_css(kit)
    (kit / "tokens" / "tokens.css").write_text(css)
    print(f"Built {kit / 'tokens' / 'tokens.css'} ({css.count(';')} variables)" + (f"; filled components for {fixed} colours" if fixed else ""))


def fetch(url: str, limit: int = 3_000_000) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            raw = r.read(limit)
            charset = r.headers.get_content_charset() or "utf-8"
        return raw.decode(charset, errors="replace")
    except urllib.error.URLError as e:
        # Python from python.org on a Mac has no certificates until its installer step is run; the system curl does.
        if "CERTIFICATE" not in str(e).upper():
            raise
        r = subprocess.run(["curl", "-sSL", "--max-time", "20", "-A", UA, url], capture_output=True)
        if r.returncode != 0:
            raise RuntimeError(r.stderr.decode(errors="replace").strip() or "curl failed")
        return r.stdout[:limit].decode("utf-8", errors="replace")


HEX_RE = re.compile(r"#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b")
RGB_RE = re.compile(r"rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})(?:[\s,/]+([\d.]+%?))?\s*\)")
FONT_RE = re.compile(r"font-family\s*:\s*([^;}{]+)", re.I)
VAR_RE = re.compile(r"(--[\w-]+)\s*:\s*([^;}{]+)")
FACE_RE = re.compile(r"@font-face\s*{[^}]*?font-family\s*:\s*['\"]?([^;'\"]+)", re.I)


def colours_in(text: str) -> list:
    found = []
    for m in HEX_RE.finditer(text):
        h = m.group(0)[1:]
        if len(h) == 8:
            if int(h[6:], 16) < 51:
                continue  # nearly transparent
            h = h[:6]
        elif len(h) == 4:
            if int(h[3], 16) < 3:
                continue
            h = h[:3]
        found.append(rgb_to_hex(hex_to_rgb(h)))
    for m in RGB_RE.finditer(text):
        alpha = m.group(4)
        if alpha is not None:
            av = float(alpha.rstrip("%")) / (100 if alpha.endswith("%") else 1)
            if av < 0.2:
                continue
        found.append(rgb_to_hex(tuple(int(m.group(i)) for i in (1, 2, 3))))
    return found


def cmd_site(a):
    url = a.url if "://" in a.url else "https://" + a.url
    try:
        html = fetch(url)
    except Exception as e:  # noqa: BLE001
        stop(f"could not read {url}: {e}. Ask for screenshots of the site instead.")
    sheets = re.findall(r"<link[^>]+rel=[\"']?stylesheet[\"']?[^>]*>", html, re.I)
    hrefs = []
    for tag in sheets:
        m = re.search(r"href=[\"']([^\"']+)", tag)
        if m:
            hrefs.append(urllib.parse.urljoin(url, m.group(1)))
    css_parts = re.findall(r"<style[^>]*>(.*?)</style>", html, re.I | re.S)
    inline = " ".join(re.findall(r"style=[\"']([^\"']+)", html, re.I))
    read, failed = [], []
    for h in hrefs[:12]:
        try:
            css_parts.append(fetch(h))
            read.append(h)
        except Exception:  # noqa: BLE001
            failed.append(h)
    css = "\n".join(css_parts) + "\n" + inline
    counts = {}
    for c in colours_in(css):
        counts[c] = counts.get(c, 0) + 1
    merged = merge([(hex_to_rgb(k), v) for k, v in counts.items()], within=2.0)
    total = sum(v for _, v in merged) or 1
    fonts = {}
    for m in FONT_RE.finditer(css):
        fam = m.group(1).replace("!important", "").strip()
        if "var(" in fam:
            continue
        fonts[fam] = fonts.get(fam, 0) + 1
    variables = {}
    for name, val in VAR_RE.findall(css):
        val = val.strip()
        if colours_in(val) or re.search(r"font|serif|sans|mono", name + val, re.I):
            variables.setdefault(name, val)
    google = re.findall(r"fonts\.googleapis\.com/css2?\?family=([^\"'&]+)", html)
    theme = re.search(r"<meta[^>]+name=[\"']theme-color[\"'][^>]+content=[\"']([^\"']+)", html, re.I)
    title = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
    out = {
        "url": url, "read": today(), "title": title.group(1).strip() if title else None,
        "stylesheets_read": read, "stylesheets_failed": failed,
        "colors": [{"hex": rgb_to_hex(rgb), "uses": n, "share": round(n / total, 3)} for rgb, n in merged[:30]],
        "font_families": sorted(({"family": k, "uses": v} for k, v in fonts.items()), key=lambda x: -x["uses"])[:15],
        "font_faces": sorted(set(f.strip() for f in FACE_RE.findall(css))),
        "google_fonts": sorted(set(urllib.parse.unquote_plus(g).split(":")[0] for g in google)),
        "variables": dict(list(variables.items())[:60]),
        "theme_color": theme.group(1) if theme else None,
        "note": "Counts are uses in the CSS, not area on the page. A colour enters the tokens only if it is used often or seen on the page.",
    }
    text = json.dumps(out, indent=2)
    if a.out:
        Path(a.out).parent.mkdir(parents=True, exist_ok=True)
        Path(a.out).write_text(text + "\n")
        print(f"Wrote {a.out}")
    print(f"{len(out['colors'])} colours, {len(out['font_families'])} font stacks, {len(read)} stylesheets read"
          + (f", {len(failed)} refused" if failed else ""))
    for c in out["colors"][:12]:
        print(f"  {c['hex']}  {c['uses']} uses")
    for f in out["font_families"][:6]:
        print(f"  font: {f['family']}  ({f['uses']})")
    if out["font_faces"]:
        print("  web fonts loaded: " + ", ".join(out["font_faces"][:8]))


def cmd_colors(a):
    need_pillow()
    imgs = images_in(a.paths)
    combined = []
    per = []
    for p in imgs:
        pal = palette(p, a.n)
        per.append({"image": str(p), "palette": [{"hex": rgb_to_hex(c), "share": round(s, 3)} for c, s in pal]})
        combined += [(c, s / len(imgs)) for c, s in pal]
    overall = merge(combined, within=3.0)
    for c, s in overall[:14]:
        seen = sum(1 for x in per if any(delta_e(hex_to_rgb(y["hex"]), c) < 3 for y in x["palette"]))
        print(f"{rgb_to_hex(c)}  {s:6.1%}  in {seen} of {len(imgs)} images")
    if a.out:
        Path(a.out).write_text(json.dumps({"images": per, "overall": [{"hex": rgb_to_hex(c), "share": round(s, 3)} for c, s in overall[:20]]}, indent=2) + "\n")
        print(f"Wrote {a.out}")


def need_kit(folder: Path) -> None:
    if not (folder / "kit.json").exists():
        stop(f"no kit in {folder}: onboard the brand first")


def cmd_compare(a):
    need_pillow()
    need_kit(Path(a.kit))
    brand = [(name, rgb) for name, rgb, _ in kit_colours(Path(a.kit))]
    if not brand:
        stop("the kit has no colours yet")
    pal = palette(Path(a.asset), 12)
    rows, shares = [], {"match": 0.0, "close": 0.0, "off": 0.0}
    for rgb, share in pal:
        name, ref = min(brand, key=lambda b: delta_e(rgb, b[1]))
        d = delta_e(rgb, ref)
        cls = "match" if d < 3 else "close" if d < 8 else "off"
        shares[cls] += share
        rows.append({"hex": rgb_to_hex(rgb), "share": round(share, 3), "nearest": name, "nearest_hex": rgb_to_hex(ref), "delta_e": round(d, 1), "class": cls})
    score = round(100 * min(1.0, shares["match"] + 0.6 * shares["close"]))
    out = {"asset": a.asset, "palette": rows, "shares": {k: round(v, 3) for k, v in shares.items()}, "color_token_score": score,
           "note": "Photographs carry colours of their own: judge the off share on grounds, type and shapes."}
    for r in rows:
        print(f"{r['hex']}  {r['share']:6.1%}  -> {r['nearest']} {r['nearest_hex']}  ΔE {r['delta_e']:>5}  {r['class']}")
    print(f"match {shares['match']:.0%} · close {shares['close']:.0%} · off-palette {shares['off']:.0%} · colour token score {score}")
    if a.out:
        Path(a.out).write_text(json.dumps(out, indent=2) + "\n")
        print(f"Wrote {a.out}")


def cmd_approve(a):
    d = Path(a.folder)
    need_kit(d)
    normalise(d)
    problems = []
    rows = all_tokens(d)
    by_thing = {t: [r for r in rows if r[0] == t] for t in THINGS}
    gaps = (d / "brand.md").read_text().lower().split("## gaps", 1)[-1] if (d / "brand.md").exists() else ""
    gap_words = {"color": ("colour", "color"), "type": ("type", "font"), "layout": ("layout", "spacing", "margin")}
    for thing in THINGS:
        if not by_thing[thing] and not any(w in gaps for w in gap_words.get(thing, (thing,))):
            problems.append(f"{thing}.tokens.json: empty (fill it, or list it under Gaps in brand.md)")
    for thing, path, t in rows:
        where = f"{thing}: {'.'.join(path)}"
        if t.get("$type") not in TYPES:
            problems.append(f"{where}: $type must be one of {', '.join(sorted(TYPES))}")
        if t.get("$type") == "color" and not str(t["$value"]).startswith("{") and not color_hex(t["$value"]):
            problems.append(f"{where}: a colour needs {{colorSpace: srgb, components, hex}}")
        if t.get("$type") == "dimension" and isinstance(t["$value"], dict) and t["$value"].get("unit") not in ("px", "rem"):
            problems.append(f"{where}: a dimension's unit is px or rem (put a relative figure in $extensions.brand.relative)")
        b = ours(t)
        if not b.get("source"):
            problems.append(f"{where}: no $extensions.brand.source")
        if b.get("confidence") not in CONFIDENCE:
            problems.append(f"{where}: $extensions.brand.confidence must be {', '.join(CONFIDENCE)}")
    md = (d / "brand.md").read_text() if (d / "brand.md").exists() else ""
    rules = re.findall(r"\*\*R(\d+)\s*·", md)
    if not 6 <= len(rules) <= 14:
        problems.append(f"brand.md has {len(rules)} rules; write eight to twelve")
    if len(re.findall(r"\*\*R\d+\s*·[^\n]*\*\*\s*must", md)) < 1:
        problems.append("brand.md has no `must` rule")
    if md.count("Check:") < len(rules):
        problems.append("every rule needs a Check: line")
    if problems:
        print("Not approved yet:")
        for p in problems:
            print(f"  - {p}")
        sys.exit(1)
    (d / "tokens" / "tokens.css").write_text(build_css(d))
    meta = kit_meta(d)
    meta.update(approved=True, approved_on=today(), updated=today())
    (d / "kit.json").write_text(json.dumps(meta, indent=2) + "\n")
    counts = ", ".join(f"{len(by_thing[t])} {t}" for t in THINGS)
    print(f"Approved {meta.get('name')} on {today()}: {counts} tokens, {len(rules)} rules; tokens.css built")


def cmd_score(a):
    f = Path(a.findings)
    data = json.loads(f.read_text())
    kit_dir = f.resolve().parent.parent
    meta = kit_meta(kit_dir)
    value = {"pass": 1.0, "partial": 0.5, "fail": 0.0}
    cats = {}
    for cat in CATEGORY_WEIGHTS:
        c = (data.get("categories") or {}).get(cat) or {}
        rules = [r for r in data.get("rules", []) if r.get("category") == cat and r.get("result") in value]
        token = c.get("token_score")
        if cat == "color" and token is None and data.get("color_compare"):
            cmp_path = (f.parent / data["color_compare"]) if not Path(data["color_compare"]).is_absolute() else Path(data["color_compare"])
            if cmp_path.exists():
                token = json.loads(cmp_path.read_text()).get("color_token_score")
        if not rules and token is None:
            continue
        w = [2 if r.get("weight") == "must" else 1 for r in rules]
        rule_score = 100 * sum(value[r["result"]] * wi for r, wi in zip(rules, w)) / sum(w) if rules else None
        parts = [s for s in (rule_score, token) if s is not None]
        s = sum(parts) / len(parts)
        must_fail = any(r.get("weight") == "must" and r["result"] == "fail" for r in rules)
        if must_fail:
            s = min(s, 60)
        cats[cat] = {"score": round(s), "rules": round(rule_score) if rule_score is not None else None,
                     "tokens": round(token) if token is not None else None, "must_failed": must_fail}
    if not cats:
        stop("nothing to score: add rules with results, or token scores")
    total_w = sum(CATEGORY_WEIGHTS[c] for c in cats)
    overall = sum(cats[c]["score"] * CATEGORY_WEIGHTS[c] for c in cats) / total_w
    any_must = any(v["must_failed"] for v in cats.values())
    if any_must:
        overall = min(overall, 84)
    overall = round(overall)
    band = next(name for floor, name in BANDS if overall >= floor)

    points, reasons = 3.0, []
    if not meta.get("approved"):
        points -= 1; reasons.append("the kit is not approved yet")
    tokens = [ours(t) for _, _, t in all_tokens(kit_dir)] if meta else []
    if tokens:
        inferred = sum(1 for t in tokens if t.get("confidence") in ("inferred", "gap")) / len(tokens)
        if inferred > 0.3:
            points -= 1; reasons.append(f"{inferred:.0%} of the tokens are inferred or gaps")
        elif inferred > 0.1:
            points -= 0.5; reasons.append(f"{inferred:.0%} of the tokens are inferred")
    q = data.get("asset_quality", "clear")
    if q == "poor":
        points -= 1; reasons.append("the asset is hard to read (small, compressed or cropped)")
    elif q == "soft":
        points -= 0.5; reasons.append("the asset is soft or low resolution")
    if "color" not in cats or cats["color"]["tokens"] is None:
        points -= 0.5; reasons.append("colour was judged by eye, not measured")
    if len(cats) < 3:
        points -= 0.5; reasons.append(f"only {len(cats)} categories could be scored")
    confidence = "High" if points >= 2.5 else "Medium" if points >= 1.5 else "Low"

    result = {"asset": data.get("asset"), "overall": overall, "band": band, "confidence": confidence,
              "confidence_reasons": reasons or ["approved kit, measured colour, clear asset"],
              "categories": cats, "weights_used": {c: CATEGORY_WEIGHTS[c] for c in cats},
              "failed": [r for r in data.get("rules", []) if r.get("result") in ("fail", "partial")],
              "scored": today()}
    data["result"] = result
    f.write_text(json.dumps(data, indent=2) + "\n")
    print(f"{data.get('asset')} · {overall} / 100 · {band} · confidence {confidence}")
    print("   ".join(f"{c.capitalize()} {v['score']}" for c, v in cats.items()))
    print("Confidence: " + "; ".join(result["confidence_reasons"]))
    if any_must:
        print("A `must` rule failed: the asset cannot score On brand until it is fixed.")


def main():
    p = argparse.ArgumentParser(prog="brandcheck")
    s = p.add_subparsers(dest="cmd", required=True)
    x = s.add_parser("start"); x.add_argument("folder"); x.add_argument("--name"); x.set_defaults(fn=cmd_start)
    x = s.add_parser("site"); x.add_argument("url"); x.add_argument("--out"); x.set_defaults(fn=cmd_site)
    x = s.add_parser("colors"); x.add_argument("paths", nargs="+"); x.add_argument("-n", type=int, default=16); x.add_argument("--out"); x.set_defaults(fn=cmd_colors)
    x = s.add_parser("compare"); x.add_argument("kit"); x.add_argument("asset"); x.add_argument("--out"); x.set_defaults(fn=cmd_compare)
    x = s.add_parser("approve"); x.add_argument("folder"); x.set_defaults(fn=cmd_approve)
    x = s.add_parser("build"); x.add_argument("folder"); x.set_defaults(fn=cmd_build)
    x = s.add_parser("score"); x.add_argument("findings"); x.set_defaults(fn=cmd_score)
    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
