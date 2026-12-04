"""Merge scraped price records into one normalized file: comparables.csv in the private data repo
(reynolm7-dev/robot-valuation-data, cloned next to this repo).

Inputs are the JSON files written by the parsers in tools/scrape/ (raw pages are not kept in the repo):
  python3 tools/merge_comps.py ../robot-valuation-data/raw/harmonicrange-2026-12.json \
      ../robot-valuation-data/raw/robotpricer-2026-12.json ../robot-valuation-data/raw/resale-2026-12.json

Rules
- One row per price record. price_type is sold (a completed sale), asking (a live listing) or new
  (a new, unused unit offered for sale, kept only as evidence of the price when new).
- Prices stay in their original currency; the desk converts.
- Dropped: parts and "for parts" units, consumer robots (vacuums, toys, hobby arms), complete cells and
  systems (welding cells, gantries), and listings priced on request.
- Each record gets a model key so the same robot from different sources lands together.
"""
import csv, json, re, sys, hashlib, os

ASOF = "2026-12"
# The price data lives in the private repo reynolm7-dev/robot-valuation-data, cloned next to this one.
# Set ASSAY_DATA to use another location.
DATA = os.environ.get("ASSAY_DATA") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "robot-valuation-data")
OUT = os.path.join(DATA, "data", "comparables.csv")

MAKES = {"FANUC": "FANUC", "KUKA": "KUKA", "ABB": "ABB", "YASKAWA": "Yaskawa", "MOTOMAN": "Yaskawa",
         "UNIVERSAL ROBOTS": "Universal Robots", "UNIVERSAL": "Universal Robots", "EPSON": "Epson",
         "KAWASAKI": "Kawasaki", "DENSO": "Denso", "STAUBLI": "Stäubli", "STÄUBLI": "Stäubli", "COMAU": "Comau",
         "NACHI": "Nachi", "OMRON": "Omron", "DOOSAN": "Doosan", "UNITREE": "Unitree", "BOSTON DYNAMICS": "Boston Dynamics",
         "UFACTORY": "UFactory", "FARINO": "Fairino", "FAIRINO": "Fairino", "DOBOT": "Dobot", "HITBOT": "Hitbot",
         "TECHMAN": "Techman", "MITSUBISHI": "Mitsubishi", "KINOVA": "Kinova", "FRANKA": "Franka"}

COBOT = re.compile(r"^(UR\d|CRX|CR-|CR\d|LBR|IIWA|GOFA|YUMI|CRB|IRB 14000|TM\d|M0609|M1013|XARM|FR\d|M1\b|CR\d|SWIFTI)", re.I)
CONSUMER = {"Robot Vacuums & Mops", "Pool Cleaning Robots", "Companion & Social Robots", "Robot Lawn Mowers",
            "Desktop Robot Arms", "Educational & Hobby Robots"}
MOBILE_OK = {"Boston Dynamics Spot", "Unitree B2", "Omron LD-250", "Omron LD-90"}
NOT_ROBOT = re.compile(r"\b(pendant only|teach pendant|motor|servo|amplifier|drive unit|board|pcb|cable|harness|gear ?box|"
                       r"reducer|battery|fan unit|module|encoder|bracket|cover|parts?\b|repair|spare|gripper|end effector|"
                       r"manual|software|license|dress pack|base plate|riser|pedestal|shaft|axis unit|7th axis|turbocharger|inverter)\b", re.I)
SYSTEM = re.compile(r"\b(cell|cells|gantry|system with|platform|line|station|turnkey|conveyor)\b", re.I)


def clean_make(s):
    s = (s or "").strip().upper()
    for k in sorted(MAKES, key=len, reverse=True):
        if s.startswith(k):
            return MAKES[k]
    return s.title()


def clean_model(make, s):
    s = re.sub(r"\s+", " ", s or "").strip(" ,")
    s = re.sub(r"(?i)^" + re.escape(make) + r"\s+", "", s)
    s = re.sub(r"(?i)^(universal robots|motoman|yaskawa)\s+", "", s)
    s = re.sub(r"(?i)\s+robot(s)?$|\s+roboterarm$", "", s)
    # Controller names and serial noise after the arm model
    s = re.split(r"(?i)\s*(?:,|\bwith\b|\bw/|\+|\bser\.?\s*nr|\bsernr|\(|\bkrc\d|\br-?30i|\br-?j3|\bcb3|\be-controller|\bsunrise)", s)[0]
    s = re.sub(r"(?<=\d)(\S*)\s+(?:19|20)\d\d$", r"\1", s)  # trailing year after a model number ("KR240-2 2000")
    return s.strip(" -/")


def key(make, model):
    k = re.sub(r"[^A-Z0-9]", "", model.upper().replace("+", "PLUS"))
    k = re.sub(r"^MOTOMAN", "", k)
    return (make.upper().replace(" ", "") + ":" + k)


def category(make, model, hint=None):
    if hint in ("Humanoid Robots",):
        return "humanoid"
    if hint in ("AGV & AMR",) or (make + " " + model) in MOBILE_OK:
        return "amr"
    if make == "Universal Robots" or COBOT.search(model) or make in ("UFactory", "Fairino", "Doosan", "Techman", "Kinova", "Franka"):
        return "cobot"
    if make == "Omron" and model.upper().startswith("TM"):
        return "cobot"
    return "arm"


def rid(*parts):
    return hashlib.sha1("|".join(map(str, parts)).encode()).hexdigest()[:10]


rows = []


def add(**r):
    r.setdefault("notes", "")
    r["category"] = r.get("category") or category(r["make"], r["model"])
    r["model_key"] = key(r["make"], r["model"])
    rows.append(r)


hr_path, rp_path, rs_path = sys.argv[1:4]

# Harmonic Range: verified sold and asking prices, most with a manufacturing year per record.
for x in json.load(open(hr_path)):
    if x.get("condition_tag") == "For parts":
        continue
    page = re.sub(r"(?i)\s+robot(?:arm)?$", "", x["page"]).strip()
    make = clean_make(page)
    if make in ("Unitree",):  # robot dog pages: consumer quadrupeds
        continue
    model = clean_model(make, page[len(page.split()[0]):] if make != "Universal Robots" else page.replace("Universal Robots", ""))
    if not model:
        continue
    add(id="hr-" + x["id"][:8], make=make, model=model, year=x.get("year_manufactured") or "",
        price=round(x["price"]), currency="USD", price_type=x["price_type"], date=(x.get("sale_date") or "")[:7],
        condition=x.get("condition_tag") or "", includes="+".join(x.get("included_components") or []),
        country="", source="Harmonic Range", channel=x.get("source") or "",
        source_url="https://www.harmonicrange.com/prices/" + x["slug"])

# RobotPricer: live listings (mostly eBay, also HGR and others). Years only where the title states one.
for x in json.load(open(rp_path)):
    cr = x["crumbs"]
    sub = cr[3] if len(cr) > 3 else ""
    if sub in CONSUMER:
        continue
    if sub == "Quadruped Robots" and x["model"] not in MOBILE_OK:
        continue
    cond = x["condition"]
    if cond in ("For parts", "Unknown") or NOT_ROBOT.search(x["title"]) or SYSTEM.search(x["title"]):
        continue
    make = clean_make(x.get("brand") or x["model"])
    model = clean_model(make, x["model"])
    hint = "Humanoid Robots" if sub == "Humanoid Robots" else "AGV & AMR" if sub == "AGV & AMR" else None
    add(id="rp-" + rid(x["listing_url"]), make=make, model=model, year=x.get("year_in_title") or "",
        price=round(x["price"]), currency=x["currency"], price_type="new" if cond == "New" else "asking",
        date=ASOF, condition=cond, includes="", country=x.get("country") or "", source="RobotPricer",
        channel=x.get("source") or "", source_url=x["page"], category=category(make, model, hint))

# resale.info: European dealer listings in EUR, many with a year in the description.
for x in json.load(open(rs_path)):
    cat = x["cat"]
    if not x["price"] or not re.search(r"(?i)robot", cat):
        continue
    text = " ".join([cat, x["model"]])
    if NOT_ROBOT.search(text) or SYSTEM.search(text) or not x["model"]:
        continue
    make = clean_make(x["make"])
    model = clean_model(make, x["model"])
    if not model:
        continue
    brand_page = x["page"][:-5]
    add(id="rs-" + x["id"], make=make, model=model, year=x.get("year") or "", price=x["price"], currency=x["cur"],
        price_type="asking", date=ASOF, condition="Used",
        includes="", country="", source="resale.info", channel="dealer",
        source_url=f"https://www.resale.info/{brand_page}/used-{brand_page}/")

# Older hand-checked cobot file: keep the rows that are not already in Harmonic Range.
seen = {(r["model_key"], r["price"], r["date"], r["price_type"]) for r in rows}
old = os.path.join(os.path.dirname(OUT), "cobot-comparables-verified-2026-11-30.csv")
for x in csv.DictReader(open(old)):
    make = "Universal Robots"
    model = x["model"]
    k = (key(make, model), int(x["price"]), x["date"], x["price_type"])
    if k in seen:
        continue
    seen.add(k)
    add(id="v-" + rid(*x.values()), make=make, model=model, year=x["year"] if x["year"].isdigit() else "", price=int(x["price"]), currency=x["currency"],
        price_type="new" if x["price_type"].startswith("new") else x["price_type"], date=x["date"], condition=x["condition"], includes=x["includes"], country="",
        source="Harmonic Range", channel="ebay", source_url=x["source_url"], notes="from the 30 Nov 2026 checked file")

# Repeats count once. Live listings: the same model, price and year (relists, multi-unit lots).
# Harmonic Range: records identical in price, year, date, condition, contents and channel, which
# show up in pairs on its pages and are almost always the same sale listed twice.
uniq, dupes = [], 0
seen_l = set()
for r in rows:
    if r["source"] == "Harmonic Range":
        k = (r["source"], r["model_key"], r["price"], r["price_type"], r["year"], r["date"], r["condition"], r["includes"], r.get("channel"))
    else:
        k = (r["source"], r["model_key"], r["price"], r["price_type"], r["year"], r.get("channel"))
    if k in seen_l:
        dupes += 1
        continue
    seen_l.add(k)
    uniq.append(r)
rows = uniq

# Years before the model existed are typos or mislabelled models.
LAUNCH = {"UNIVERSALROBOTS:UR3E": 2018, "UNIVERSALROBOTS:UR5E": 2018, "UNIVERSALROBOTS:UR10E": 2018,
          "UNIVERSALROBOTS:UR16E": 2019, "UNIVERSALROBOTS:UR20": 2022, "FANUC:LRMATE200ID": 2013,
          "FANUC:LRMATE200ID7L": 2013, "FANUC:CRX10IA": 2019, "FANUC:CRX10IAL": 2019, "FANUC:M20ID25": 2018,
          "YASKAWA:GP12": 2017, "YASKAWA:GP25": 2017, "UNITREE:G1": 2024, "UNITREE:H1": 2023}

# Flag prices that are almost certainly parts or mislabelled lots, so the desk leaves them out.
# Kept in the file for traceability. Floor: under 1,000 in any currency. Relative: under a quarter of
# the median used price for the same model, or over three times it (models with 4+ used records).
from statistics import median
by = {}
for r in rows:
    if r["price_type"] != "new":
        by.setdefault(r["model_key"], []).append(r["price"])
for r in rows:
    if r["year"] and r["model_key"] in LAUNCH and int(r["year"]) < LAUNCH[r["model_key"]]:
        r["flag"] = "year before the model was launched"
        continue
    m = median(by[r["model_key"]]) if len(by.get(r["model_key"], [])) >= 4 else None
    if r["price"] < 1000:
        r["flag"] = "below 1,000: likely a part"
    elif m and r["price_type"] != "new" and r["price"] < m / 4:
        r["flag"] = "under a quarter of the model median"
    elif m and r["price_type"] != "new" and r["price"] > m * 3:
        r["flag"] = "over three times the model median"
    else:
        r["flag"] = ""

FIELDS = ["id", "make", "model", "model_key", "category", "year", "price", "currency", "price_type", "date",
          "condition", "includes", "country", "source", "channel", "source_url", "flag", "notes"]
rows.sort(key=lambda r: (r["category"], r["make"], r["model_key"], r["price_type"], str(r["year"])))
with open(OUT, "w", newline="") as f:
    w = csv.DictWriter(f, FIELDS)
    w.writeheader()
    for r in rows:
        w.writerow({k: r.get(k, "") for k in FIELDS})

import collections
print(len(rows), "rows,", dupes, "duplicates dropped ->", os.path.normpath(OUT))
print(collections.Counter(r["source"] for r in rows))
print(collections.Counter((r["category"], r["price_type"]) for r in rows))
print(collections.Counter(r["flag"] for r in rows))
print(sum(1 for r in rows if r["year"]), "with a year;", len({r["model_key"] for r in rows}), "models")
