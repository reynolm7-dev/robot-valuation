# Real equipment from NVIDIA SimReady Assets (huggingface.co/datasets/nvidia/simready-assets, CC BY 4.0), set in the
# floor's pictures and repainted in the kit's paints, so that it stands in the same light as our own models.
#
# The models aren't in this repository (they run to hundreds of megabytes). Fetch them once with
#
#   mkdir -p simready/raw && cd simready/raw && python <repo>/tools/simready/dl.py <asset> ...
#
# and point SIMREADY at that raw folder. ASSETS lists what the pictures use. A model is read from its USD files once and
# kept beside them as a .blend. Skip any asset with a maker's logo or readable brand text: CC BY doesn't cover trademarks.
import glob
import os
import re

import bpy
from mathutils import Matrix, Vector

from kit import mat

RAW = os.environ.get('SIMREADY', os.path.join(os.getcwd(), 'raw'))
ASSETS = ['rack_long_empty_a01', 'warehouse_conveyorBelt_a08', 'equipment_robot_charger_a01', 'powerTool_welding_station_d01',
          'warehouse_packingTable_heavyDuty_c02', 'furniture_workbench_standard_e01', 'pallet_a01', 'warehouse_cardboardBox_sealed_d01', 'warehouse_klt_small_a01']
WORDS = [('cardboard', 'card'), ('wood', 'wood'), ('glass|trans', 'glass'), ('rubber|tire', 'rubber'), ('chrome|alumini|stainless|steel|zinc', 'steel'), ('gold|brass|bronze|copper', 'brass'),
         ('red', 'rose2'), ('blue', 'slate'), ('green', 'verte'), ('yellow|orange', 'ochre'), ('white', 'cream'), ('black|dark', 'umber'), ('gr[ae]y', 'stone'), ('metal', 'steel2')]


def _fill(me, mats, index=None):
    """Give a mesh these materials. Clearing the old ones also forgets which face had which, so that is put back."""
    index = index or [p.material_index for p in me.polygons]
    me.materials.clear()
    for m in mats:
        me.materials.append(m)
    me.polygons.foreach_set('material_index', index)


def _keep(asset):
    """The asset's visible meshes in a .blend: each a plain object, its place worked in, its materials' names noted."""
    path = f'{RAW}/{asset}.blend'
    if os.path.exists(path):
        return path
    was = set(bpy.data.objects)
    bpy.ops.wm.usd_import(filepath=sorted(glob.glob(f'{RAW}/{asset}/simready_usd/*.usd*'))[0], import_guide=False, import_proxy=False,
                          import_render=True, import_textures_mode='IMPORT_NONE', support_scene_instancing=True)
    new = [o for o in bpy.data.objects if o not in was]
    bpy.context.view_layer.update()
    out = []
    for i in bpy.context.evaluated_depsgraph_get().object_instances:
        o = i.object.original
        if o not in new or o.type != 'MESH' or re.search('collision|collider|physics', o.name.lower()):
            continue
        me = o.data.copy()
        me.transform(i.matrix_world)
        names = [s.material.name.split('.')[0] if s.material else '' for s in o.material_slots] or ['']
        _fill(me, [None] * len(names))
        out.append((o.name, me, names))
    for o in new:
        bpy.data.objects.remove(o)
    keep = set()
    for name, me, names in out:
        o = bpy.data.objects.new(name, me)
        o['paints'] = '|'.join(names)
        keep.add(o)
    bpy.data.libraries.write(path, keep)
    for o in keep:
        bpy.data.objects.remove(o)
    return path


def put(M, asset, x=0, y=0, z=0, turn=0, k=1, size=None, paints=None, only=None, where=None):
    """Stand a SimReady model on (x, y, z): the middle of its foot there, turned about z, scaled by k or made to fill
    size = (w, d, h). paints: {pattern in a material's name: one of the kit's paints}. only: a pattern for its parts'
    names. where(centre of a face, paint) -> paint, to tell apart what the file paints alike, or None to leave a face out."""
    with bpy.data.libraries.load(_keep(asset)) as (src, dst):
        dst.objects = list(src.objects)
    objs = [o for o in dst.objects if not only or re.search(only, o.name)]
    for o in dst.objects:
        if o not in objs:
            bpy.data.objects.remove(o)
    vs = [v.co for o in objs for v in o.data.vertices]
    lo, hi = Vector([min(v[i] for v in vs) for i in range(3)]), Vector([max(v[i] for v in vs) for i in range(3)])
    s = Vector((k, k, k)) if size is None else Vector([size[i] / (hi[i] - lo[i]) for i in range(3)])
    T = (M.stack[-1] @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn * 3.141592653589793 / 180, 4, 'Z') @ Matrix.Diagonal((*s, 1))
         @ Matrix.Translation((-(lo.x + hi.x) / 2, -(lo.y + hi.y) / 2, -lo.z)))
    for o in objs:
        me, names = o.data, o['paints'].lower().split('|')
        cols = [next((p for q, p in list((paints or {}).items()) + WORDS if re.search(q, n)), 'stone') for n in names]
        index = [min(p.material_index, len(cols) - 1) for p in me.polygons]
        if where:
            mid = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
            got = [where(Vector([(p.center[i] - mid[i]) * s[i] for i in range(3)]), cols[j]) for p, j in zip(me.polygons, index)]
            if None in got:
                import bmesh
                bm = bmesh.new()
                bm.from_mesh(me)
                bm.faces.ensure_lookup_table()
                bmesh.ops.delete(bm, geom=[bm.faces[i] for i, c in enumerate(got) if c is None], context='FACES')
                bm.to_mesh(me)
                bm.free()
                got = [c for c in got if c is not None]
            cols = sorted(set(got))
            index = [cols.index(c) for c in got]
        _fill(me, [c if not isinstance(c, str) else mat(c, rough=.38, metal=.35) if c in ('steel', 'steel2') else mat(c) for c in cols], index)
        o.matrix_world = T
        M.n += 1
        o.pass_index = M.index()
        bpy.context.scene.collection.objects.link(o)
        M.objs.append(o)
    return Vector(((hi.x - lo.x) * s.x, (hi.y - lo.y) * s.y, (hi.z - lo.z) * s.z))
