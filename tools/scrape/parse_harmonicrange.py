import re, json, glob, os, sys
out = []
for f in sorted(glob.glob(sys.argv[1] + "/*.html")):
    slug = os.path.basename(f)[:-5]
    s = open(f, encoding="utf-8").read()
    # Unescape the React flight payload chunks
    chunks = re.findall(r'self\.__next_f\.push\(\[1,"(.*?)"\]\)</script>', s, flags=re.S)
    txt = "".join(json.loads('"' + c + '"') for c in chunks)
    title = re.search(r"<title>(.*?) Price Data", s)
    m = re.search(r'"comps":(\[.*?\])\s*[,}]', txt)
    if not m:
        print("no comps", slug, file=sys.stderr); continue
    # find balanced array
    i = txt.index('"comps":') + 8; depth = 0
    for j in range(i, len(txt)):
        if txt[j] == "[": depth += 1
        elif txt[j] == "]":
            depth -= 1
            if depth == 0: break
    comps = json.loads(txt[i:j+1])
    make_model = title.group(1) if title else slug
    for c in comps:
        out.append({"page": make_model, "slug": slug, **c})
json.dump(out, open(sys.argv[2], "w"), indent=0)
print(len(out), "records from", len(set(o["slug"] for o in out)), "pages")
