import json,urllib.request,os,sys
for a in sys.argv[1:]:
    t=json.load(urllib.request.urlopen(f"https://huggingface.co/api/datasets/nvidia/simready-assets/tree/main/{a}?recursive=true"))
    for x in t:
        p=x['path']
        if x['type']!='file' or not p.endswith(('.usd','.usda','.usdc')) or '/runnables/' in p: continue
        if x.get('size',0)>60e6: print('skip big',p); continue
        os.makedirs(os.path.dirname(p),exist_ok=True)
        if not os.path.exists(p): urllib.request.urlretrieve(f"https://huggingface.co/datasets/nvidia/simready-assets/resolve/main/{p}",p)
    print('ok',a)
