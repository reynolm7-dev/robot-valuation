import re,json,glob,sys,html,os
out={}
for f in sorted(glob.glob(sys.argv[1]+'/*.html')):
    s=open(f,encoding='utf-8',errors='replace').read()
    meta={}
    for m in re.finditer(r"data-maschine='([^']*)' data-maschine1='([^']*)' data-maschine2='([^']*)' data-item-number='(\d+)' data-cur='(\w*)' data-sellerid='[^']*' data-price='(\d+)'",s):
        meta[m.group(4)]=m.groups()
    t=html.unescape(re.sub(r'\s+',' ',re.sub(r'<script.*?</script>|<[^>]+>',' ',s,flags=re.S)))
    parts=re.split(r'item-No\.: (\d+)',t)
    for i in range(1,len(parts),2):
        iid=parts[i]; body=parts[i+1][:3000]
        if iid not in meta or iid in out: continue
        make,model,cat,_,cur,price=meta[iid]
        y=re.search(r'(?:Year of (?:manufacture|construction)|Year|Baujahr)\s*:?\s*(?:\d{1,2}/)?((?:19[89]|20[0-2])\d)',body)
        loc=re.search(r'Location:\s*([^;]{0,40}?)\s*(?:price|Price|\.merk)',body)
        out[iid]=dict(id=iid,make=html.unescape(make).strip(),model=html.unescape(model).strip(' ,'),cat=html.unescape(cat).strip(),cur=cur,price=int(price),year=int(y.group(1)) if y else None,cond='new' if re.search(r'\bnew\b',body[:120],re.I) and 'used' not in body[:120] else 'used',desc=body[:400],page=os.path.basename(f))
out=list(out.values())
json.dump(out,open(sys.argv[2],'w'),indent=0)
rob=[o for o in out if o['price']>0 and re.search(r'robot|roboter',o['cat'],re.I) and not re.search(r'part|board|harness|module|unit|amplif|shaft|cable|controller only|gripper|teach',o['cat']+' '+o['model'],re.I)]
print(len(out),len(rob),sum(1 for o in rob if o['year']))
