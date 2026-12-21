# Export every mesh of a SimReady asset as world-space triangles (JSON), for the line tracer.
import sys,json,glob,numpy as np
from pxr import Usd,UsdGeom
for a in sys.argv[1:]:
    roots=[p for p in glob.glob(f'raw/{a}/simready_usd/*.usd*')]
    if not roots: print('no root',a); continue
    st=Usd.Stage.Open(roots[0]); up=UsdGeom.GetStageUpAxis(st); mpu=UsdGeom.GetStageMetersPerUnit(st)
    cache=UsdGeom.XformCache(); P=[];T=[];n=0
    for prim in Usd.PrimRange.Stage(st, Usd.TraverseInstanceProxies()):
        if not prim.IsA(UsdGeom.Mesh): continue
        im=UsdGeom.Imageable(prim)
        if im.ComputeVisibility()=='invisible' or im.ComputePurpose() in ('guide','proxy'): continue
        if 'collision' in str(prim.GetPath()).lower() or 'physics' in str(prim.GetPath()).lower(): continue
        m=UsdGeom.Mesh(prim); pts=m.GetPointsAttr().Get(); fc=m.GetFaceVertexCountsAttr().Get(); fi=m.GetFaceVertexIndicesAttr().Get()
        if not pts or not fc: continue
        M=np.array(cache.GetLocalToWorldTransform(prim)); p=np.array(pts,dtype=float); p=np.c_[p,np.ones(len(p))]@M; p=p[:,:3]*mpu
        if up=='Z': p=p[:,[0,2,1]]*[1,1,-1]  # to Y-up
        k=0
        for c in fc:
            for j in range(1,c-1): T.append((n+fi[k],n+fi[k+j],n+fi[k+j+1]))
            k+=c
        P.extend(p.tolist()); n+=len(p)
    P=np.round(np.array(P),4); print(a,up,mpu,'verts',len(P),'tris',len(T),'size m',(P.max(0)-P.min(0)).round(2) if len(P) else '-')
    json.dump({'p':P.ravel().tolist(),'t':np.array(T).ravel().tolist()},open(f'{a}.json','w'))
