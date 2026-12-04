import re, json, glob, os, html, sys
out, models = [], []
for f in sorted(glob.glob(sys.argv[1] + "/*.html")):
    s = open(f, encoding="utf-8").read()
    lds = [json.loads(x) for x in re.findall(r'application/ld\+json">(.*?)</script>', s, re.S)]
    prod = next((x for x in lds if x.get("@type") == "Product"), None)
    crumbs = next((x for x in lds if x.get("@type") == "BreadcrumbList"), {"itemListElement": []})
    if not prod: continue
    names = [c["name"] for c in crumbs["itemListElement"]]
    spec = dict(re.findall(r'<dt[^>]*>\s*([^<]+?)\s*</dt>\s*<dd[^>]*>\s*([^<]+?)\s*</dd>', s))
    url = crumbs["itemListElement"][-1]["item"] if crumbs["itemListElement"] else ""
    models.append({"name": prod["name"], "brand": prod.get("brand"), "crumbs": names, "url": url, "spec": spec})
    equip = s.split("active part listings")[0]
    for row in re.findall(r"<tr>(.*?)</tr>", equip, re.S):
        title = re.search(r'data-label="Listing"><a href="([^"]+)"[^>]*>(.*?)<span', row, re.S)
        price = re.search(r'data-label="Price">\s*([^<]*)<', row)
        cond = re.search(r'data-label="Condition">\s*([^<]*)<', row)
        loc = re.search(r'aria-label="Country ([A-Z]{2})"', row)
        src = re.search(r'class="badge[^"]*">([^<]+)<', row)
        if not (title and price): continue
        p = price.group(1).strip()
        cur = "USD" if p.startswith("$") else "EUR" if p.startswith("€") else "GBP" if p.startswith("£") else p[:3]
        num = re.sub(r"[^\d.]", "", p)
        if not num: continue
        t = html.unescape(re.sub(r"\s+", " ", title.group(2))).strip()
        yr = re.findall(r"\b(19[89]\d|20[0-2]\d)\b", t)
        out.append({"model": prod["name"], "brand": prod.get("brand"), "crumbs": names, "page": url, "title": t, "listing_url": html.unescape(title.group(1)).split("?")[0],
                    "price": float(num), "currency": cur, "condition": cond.group(1).strip() if cond else "", "country": loc.group(1) if loc else "",
                    "source": src.group(1).strip() if src else "", "year_in_title": int(yr[0]) if yr else None})
json.dump(out, open(sys.argv[2], "w"), indent=0); json.dump(models, open(sys.argv[3], "w"), indent=0)
import collections
print(len(out), "listings,", len(models), "models")
print(collections.Counter(o["condition"] for o in out)); print(collections.Counter(o["currency"] for o in out)); print(collections.Counter(o["source"] for o in out))
print(collections.Counter(m["crumbs"][2] if len(m["crumbs"])>2 else "?" for m in models))
print(collections.Counter((m["crumbs"][3] if len(m["crumbs"])>4 else "-") for m in models).most_common(20))
print(sum(1 for o in out if o["year_in_title"]), "with a year in the title")
print(models[0]["spec"])
