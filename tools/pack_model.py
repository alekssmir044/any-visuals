"""Pack the animated 17 from the Blender master for the single-draw WebGL renderer.

Blender --background ANY-17-winter.blend --python tools/pack_model.py -- assets/winter/mesh.js
The pivots, start angle, units and material names follow the 2.2 holiday model.
"""
import base64
import collections
import math
import struct
import sys
import zlib
from pathlib import Path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

OUT = Path(sys.argv[sys.argv.index('--') + 1])
scene = bpy.context.scene
scene.frame_set(1)
ids = {
    'Midnight': 0, 'Fir lacquer': 1, 'Moss edge': 2, 'Rose bauble': 3,
    'Garnet edge': 4, 'Champagne': 5, 'Polished champagne': 6,
    'Starlight': 7, '17 • Cranberry velvet': 8, '17 • Ivory shearling': 9,
    '17 • Brushed fibers': 10, 'Frost / Chantilly powder': 11,
    'Frost / Powder crystals': 12, 'Frost / Sunlit crystals': 13,
    'Frost / Glacier blue': 14, 'Frost / Silvery firn': 15
}
# Keep the full cloth surface. The two forms under the pile use alternate
# rings of their regular lofts, preserving the seams and original normals.
lofts = {
    '17 • Folded Santa crown': (132, 143, 1, 1, False),
    '17 • Turned fur cuff': (300, 68, 2, 2, True),
    '17 • Pompom': (152, 81, 2, 2, False),
}
def serial(name):
    return int(name.split('.')[-1]) if '.' in name else 0

def mat_id(name):
    return ids[name.split(' • ')[0]] if name.startswith('Starlight') else ids[name]

def q(x):
    return round(x*128)

def sample_geometry(obj, me):
    name = obj.name
    if name in lofts:
        cols, rows, cs, rs, closed = lofts[name]
        assert len(me.vertices) == cols*rows
        for row in range(0,rows if closed else rows-1,rs):
            nextrow = (row+rs)%rows
            for col in range(0,cols,cs):
                nextcol = (col+cs)%cols
                a,b,c,d = [r*cols+x for r,x in [(row,col),(nextrow,col),(nextrow,nextcol),(row,nextcol)]]
                yield (a,b,c),0,None
                yield (a,c,d),0,None
        if not closed:
            for i in range(cs,cols-cs,cs):
                top = (rows-1)*cols
                yield (0,i,i+cs),0,None
                yield (top,top+i+cs,top+i),0,None
    elif name in ('17 • Cuff pile','17 • Tassel pile'):
        # Keep alternating tapered ribbons, including their bent silk tips.
        for i in range(0,len(me.vertices),10):
            yield (i,i+1,i+2),0,None
            yield (i,i+2,i+3),0,None
            yield (i+3,i+2,i+4),0,None
    elif name in ('Rime West shoulder','Rime One','Rime Seven'):
        cols=44
        rows=len(me.vertices)//cols
        for i in range(rows-1):
            for j in range(0,cols,2):
                k=(j+2)%cols
                a=i*cols+j; b=i*cols+k
                yield (a,b,b+cols),0,None
                yield (a,b+cols,a+cols),0,None
        for j in range(2,cols-2,2):
            end=(rows-1)*cols
            yield (0,j+2,j),0,None
            yield (end,end+j,end+j+2),0,None
    else:
        me.calc_loop_triangles()
        for tri in me.loop_triangles:
            yield tri.vertices,tri.material_index,tri.loops

def basis(obj, ev):
    # Store base positions before ice growth and stellar flicker. Keep the
    # rear face mirrored exactly as in the Blender hierarchy.
    name=obj.name
    tm=ev.matrix_world.copy()
    code=0
    if name.startswith('Rime Drip'):
        tm[1][1]=1.
        code=1+serial(name)
    if name.startswith('Star'):
        tm[0][0]=tm[1][1]=1.
        code=21+serial(name)
    return tm,code

def panel_shadows(vertices, faces, tree):
    """Bake light blocked by overlapping panels, snow, fur and metal inlays.

    Orthographic, object-space UVs, two pixels per modelling unit. RGB stores
    the three enamel depths. The lower half is the reverse of the ornament.
    The moving icicles and twinkles never cast a frozen shadow.
    """
    import numpy as np  # bundled with Blender
    width, height = 720, 656
    layers = {0: (0, 16), 1: (1, 20), 3: (2, 28)}
    atlas = np.zeros((2, height, width, 3), dtype=np.uint8)
    for side, sign in enumerate((1, -1)):
        mask = np.zeros((height, width, 3), dtype=bool)
        for tri in faces:
            mat = vertices[tri[0]][2]
            if mat not in layers:
                continue
            channel, z = layers[mat]
            pts = [vertices[j][0] for j in tri]
            if min(p.z * sign for p in pts) < z - .25:
                continue
            xy = [(p.x * 2 + width/2 - .5, p.y * 2 + height/2 - .5) for p in pts]
            (ax, ay), (bx, by), (cx, cy) = xy
            det = (bx-ax)*(cy-ay) - (by-ay)*(cx-ax)
            if abs(det) < .001:
                continue
            x0, x1 = math.floor(min(ax,bx,cx)), math.ceil(max(ax,bx,cx)) + 1
            y0, y1 = math.floor(min(ay,by,cy)), math.ceil(max(ay,by,cy)) + 1
            y, x = np.ogrid[y0:y1, x0:x1]
            u = ((x-ax)*(cy-ay) - (y-ay)*(cx-ax)) / det
            v = ((bx-ax)*(y-ay) - (by-ay)*(x-ax)) / det
            mask[y0:y1, x0:x1, channel] |= (u>=0) & (v>=0) & (u+v<=1)
        # Pad beyond the edges so bilinear and mip sampling never bleeds light.
        for axis in (0, 1):
            for _ in range(3):
                mask |= np.roll(mask, 1, axis) | np.roll(mask, -1, axis)
        rays = []
        for i in range(48):
            a = i * 2.39996323
            r = math.sqrt((i + .5)/48)
            x, y = math.cos(a)*r, math.sin(a)*r
            rays.append((Vector((x, y, sign*math.sqrt(1.-r*r))), 1+.43*y))
        for channel, z in layers.values():
            yy, xx = np.nonzero(mask[:,:,channel])
            shade = np.zeros((height, width), dtype=np.float32)
            for x, y in zip(xx.tolist(), yy.tolist()):
                origin = Vector(((x+.5-width/2)/2, (y+.5-height/2)/2, (z+.04)*sign))
                amount = 0.
                for ray, weight in rays:
                    d = tree.ray_cast(origin, ray, 34)[3]
                    if d is not None:
                        amount += weight * (1.-d/34)
                shade[y,x] = min(1.,amount/len(rays))
            for axis in (0, 1):
                shade = (2*shade + np.roll(shade,-1,axis) + np.roll(shade,1,axis))*.25
            atlas[side,:,:,channel] = np.rint(shade*255)
            print('Contact shadows', side, z, len(xx), flush=True)
    return atlas.tobytes()


def process():
    for obj in scene.objects:
        if obj.name in ('Rime West shoulder','Rime One','Rime Seven'):
            for mod in obj.modifiers:mod.show_viewport=False
        if obj.name.startswith('17 — '):
            bev=obj.modifiers.new('Rolled highlight','BEVEL')
            bev.width=.38
            bev.segments=3
            bev.limit_method='ANGLE'
            bev.angle_limit=.25
            bev.harden_normals=True
        if obj.type=='CURVE':
            obj.data.bevel_resolution=2
    dg=bpy.context.evaluated_depsgraph_get()
    v=[]; indices=[]; faces=[]; stats=collections.Counter()
    for obj in sorted(scene.objects,key=lambda x:x.name):
        if obj.type not in ('MESH','CURVE') or obj.hide_render: continue
        ev=obj.evaluated_get(dg)
        me=ev.to_mesh()
        transform,code=basis(obj,ev)
        flip=transform.to_3x3().determinant()<0
        normal_matrix=transform.to_3x3().inverted_safe().transposed()
        corners=me.corner_normals
        materials=[mat_id(m.name) for m in me.materials]
        cache={}
        if obj.name.startswith('17 — '):
            lo=[min(a.co[k] for a in me.vertices) for k in (0,1)]
            size=[max(a.co[k] for a in me.vertices)-lo[k] for k in (0,1)]
        for vi,mi,loops in sample_geometry(obj,me):
            mat=materials[mi]
            face=[]
            for j in ((2,1,0) if flip else (0,1,2)):
                vertex=me.vertices[vi[j]]
                normal=corners[loops[j]].vector if loops is not None else vertex.normal
                n=normal_matrix@normal
                n.normalize()
                if n.length_squared<.1:n=Vector((0,0,1))
                key=(vi[j],mat,*(round(x*127) for x in n))
                if key not in cache:
                    p=transform@vertex.co
                    if code:extra=(q(transform[0][3]),q(transform[1][3]))
                    elif mat in (1,3):extra=tuple(round((p[k]-lo[k])/size[k]*8192) for k in (0,1))
                    else:extra=(0,0)
                    cache[key]=len(v)
                    v.append((p,n,mat,code,extra))
                face.append(cache[key])
            if len(set(face))<3:continue
            indices.extend(face)
            stats[mat]+=1
            if mat not in (7,10,12,13,14,15):faces.append(face)
        ev.to_mesh_clear()
    print('Vertices',len(v),'faces',len(indices)//3,'materials',sorted(stats.items()),flush=True)
    bvh=BVHTree.FromPolygons([a[0] for a in v],faces,all_triangles=True)
    directions=[]
    for i in range(32):
        angle=i*2.39996323
        z=(i+.5)/32
        directions.append((math.sqrt(1-z*z)*math.cos(angle),math.sqrt(1-z*z)*math.sin(angle),z))
    occlusion={}
    def accessibility(p,n,mat):
        if mat not in (8,9,11):return 127
        key=tuple(q(x) for x in p)
        if key in occlusion:return occlusion[key]
        a=n.orthogonal().normalized()
        b=n.cross(a)
        origin=p+n*.082
        total=0.
        for x,y,z in directions:
            dist=bvh.ray_cast(origin,a*x+b*y+n*z,39)[3]
            if dist is not None:total+=1.-dist/39
        ao=round(127*(1-total/32))
        occlusion[key]=ao
        return ao
    stream=bytearray(struct.pack('<II',len(v),len(indices)))
    for p,n,m,c,extra in v:
        ao=accessibility(p,n,m)
        stream.extend(struct.pack('<4h4b2h',*(q(x) for x in p),m+32*c,*(round(x*127) for x in n),ao,*extra))
    stream.extend(struct.pack('<%dI'%len(indices),*indices))
    stream.extend(panel_shadows(v, faces, bvh))
    packed=zlib.compress(bytes(stream),9)
    text='// Generated by tools/pack_model.py. Positions, normals, visibility, pivots, indices, shadows.\n'
    text+="window.WinterMesh = '"+base64.b64encode(packed).decode('ascii')+"';\n"
    OUT.write_text(text)
    print('Raw',len(stream),'zlib',len(packed),'written',OUT.stat().st_size,flush=True)
process()
