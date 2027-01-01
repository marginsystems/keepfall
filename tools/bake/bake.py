"""Bakes sky and bounce light for the fixed world with Cycles.

blender -b --factory-startup --python-exit-code 1 -P tools/bake/bake.py -- [samples]
or: uv run --python 3.11 --with bpy==4.5.* --with pillow python tools/bake/bake.py [samples]

Direct sunlight is left out: the game draws it live. The atlas holds the light a white
diffuse surface sends back, stored as sRGB(light / range).
"""
import json, sys, time
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'tools/bake/cache'
OUT = ROOT / 'public/world'
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
SAMPLES = int(args[0]) if args else 128
t0 = time.time()
log = lambda *a: print(f'{time.time() - t0:6.1f}', *a, flush=True)

head = json.loads((CACHE / 'world.json').read_text())
blob = (CACHE / 'world.bin').read_bytes()
sky = json.loads((OUT / 'sky.json').read_text())
N = head['atlas']

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
for kind in ('METAL', 'OPTIX', 'CUDA'):
    try:
        prefs.compute_device_type = kind
        prefs.get_devices()
        if any(d.type == kind for d in prefs.devices):
            for d in prefs.devices:
                d.use = d.type == kind
            scene.cycles.device = 'GPU'
            break
    except TypeError:
        pass
log('device', scene.cycles.device)
scene.cycles.samples = SAMPLES
scene.cycles.max_bounces = 4
scene.cycles.diffuse_bounces = 4
scene.cycles.use_denoising = False
scene.render.bake.use_selected_to_active = False
scene.render.bake.target = 'IMAGE_TEXTURES'
scene.render.bake.use_clear = True

world = bpy.data.worlds.new('Sky')
scene.world = world
world.use_nodes = True
nt = world.node_tree
env = nt.nodes.new('ShaderNodeTexEnvironment')
env.image = bpy.data.images.load(str(OUT / 'sky.hdr'))
bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
nt.links.new(env.outputs['Color'], bg.inputs['Color'])
bg.inputs['Strength'].default_value = 1.0

sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
scene.collection.objects.link(sun)
sun.data.energy = sky['sunEnergy']
sun.data.color = sky['sunColor']
sun.data.angle = 0.02
sx, sy, sz = sky['sun']
sun.rotation_euler = Vector((sx, -sz, sy)).to_track_quat('Z', 'Y').to_euler()


def material(name, albedo, image=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    tree = m.node_tree
    for n in list(tree.nodes):
        if n.type != 'OUTPUT_MATERIAL':
            tree.nodes.remove(n)
    out = next(n for n in tree.nodes if n.type == 'OUTPUT_MATERIAL')
    d = tree.nodes.new('ShaderNodeBsdfDiffuse')
    d.inputs['Color'].default_value = (*albedo, 1)
    tree.links.new(d.outputs[0], out.inputs['Surface'])
    if image:
        t = tree.nodes.new('ShaderNodeTexImage')
        t.image = image
        tree.nodes.active = t
    return m


def to_blender(a):
    return np.c_[a[:, 0], -a[:, 2], a[:, 1]]


def mesh_object(name, pos, tri, mat, uv=None, normals=None):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(pos))
    me.vertices.foreach_set('co', pos.astype('f4').ravel())
    me.loops.add(tri.size)
    me.loops.foreach_set('vertex_index', tri.astype('i4').ravel())
    me.polygons.add(len(tri))
    me.polygons.foreach_set('loop_start', np.arange(0, tri.size, 3, dtype='i4'))
    me.update(calc_edges=True)
    if uv is not None:
        me.uv_layers.new(name='light').data.foreach_set('uv', uv[tri.ravel()].astype('f4').ravel())
    if normals is not None:
        me.polygons.foreach_set('use_smooth', np.ones(len(tri), bool))
        me.normals_split_custom_set_from_vertices(normals.tolist())
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


image = bpy.data.images.new('Light', N, N, float_buffer=True, alpha=True)
objects = []
for p in head['parts']:
    c = p['count']
    pos = np.frombuffer(blob, '<f4', c * 3, p['position']).reshape(-1, 3)
    nor = np.frombuffer(blob, '<f4', c * 3, p['normal']).reshape(-1, 3)
    uv = np.frombuffer(blob, '<f4', c * 2, p['light']).reshape(-1, 2)
    tri = np.frombuffer(blob, '<u4', p['triangles'] * 3, p['index']).reshape(-1, 3)
    objects.append(mesh_object(p['surface'], to_blender(pos), tri, material(p['surface'], p['albedo'], image), uv, to_blender(nor)))

BOX = np.array([[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]])[:, ::-1].copy()
stone = material('proxy', (0.3, 0.26, 0.2))
for i, (x0, y0, z0, x1, y1, z1) in enumerate(head['solids']):
    c = np.array([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], 'f4')
    mesh_object(f'proxy{i}', to_blender(c), BOX, stone)
sea = head['sea']
mesh_object('sea', to_blender(np.array([[-600, sea, -600], [-600, sea, 800], [600, sea, 800], [600, sea, -600]], 'f4')),
            np.array([[0, 1, 2], [0, 2, 3]]), material('sea', (0.03, 0.07, 0.08)))


def capture(img, margin):
    total = np.zeros(img.size[0] * img.size[1] * 4, 'f4')
    for kind, energy in (('DIRECT', 0.0), ('INDIRECT', sky['sunEnergy'])):
        sun.data.energy = energy
        if 'FINISHED' not in bpy.ops.object.bake(type='DIFFUSE', pass_filter={kind}, margin=margin):
            raise RuntimeError(f'{kind} bake failed')
        px = np.empty_like(total)
        img.pixels.foreach_get(px)
        log(img.name, kind, px.reshape(-1, 4)[:, :3].mean(0))
        total += px if kind == 'DIRECT' else px * np.tile([1, 1, 1, 0], len(px) // 4).astype('f4')
    sun.data.energy = sky['sunEnergy']
    return total.reshape(img.size[1], img.size[0], 4)


for ob in objects:
    ob.select_set(True)
bpy.context.view_layer.objects.active = objects[0]
light = capture(image, 3)
rgb = light[..., :3]
if not np.isfinite(rgb).all() or rgb.max() <= 0:
    raise ValueError('empty or nonfinite atlas')
np.save(CACHE / 'light.npy', rgb)

g = head['grid']
nx, ny, nz = g['counts']
o, s = np.array(g['origin']), np.array(g['spacing'])
k, j, i = np.meshgrid(np.arange(nz), np.arange(ny), np.arange(nx), indexing='ij')
centres = o + np.stack([i, j, k], -1).reshape(-1, 3) * s
axes = np.array([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], 'f4')
quads = []
for n in axes:
    a = np.array([0, 1, 0] if abs(n[0]) > .5 else [1, 0, 0], 'f4')
    b = np.cross(n, a)
    quads.append([(n + a * u + b * v) * 0.01 for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
quads = np.array(quads)
verts = (centres[:, None, None, :] + quads[None]).reshape(-1, 3)
count = len(centres) * 6
cols = 512
rows = (count + cols - 1) // cols
r, c = np.divmod(np.arange(count), cols)
corner = np.array([[0, 0], [1, 0], [1, 1], [0, 1]], 'f4')
uv = ((np.stack([c, r], -1)[:, None, :] + corner[None]) / np.array([cols, rows])).reshape(-1, 2)
base = np.arange(count)[:, None] * 4
tri = np.concatenate([base + [0, 1, 2], base + [0, 2, 3]], 1).reshape(-1, 3)
pimg = bpy.data.images.new('Probes', cols * 2, rows * 2, float_buffer=True, alpha=True)
probes = mesh_object('probes', to_blender(verts), tri, material('white', (1, 1, 1), pimg), uv)
for ch in ('diffuse', 'glossy', 'transmission', 'shadow', 'volume_scatter'):
    setattr(probes, 'visible_' + ch, False)
bpy.ops.object.select_all(action='DESELECT')
probes.select_set(True)
bpy.context.view_layer.objects.active = probes
scene.cycles.samples = max(32, SAMPLES // 2)
px = capture(pimg, 0)
vals = px.reshape(rows, 2, cols, 2, 4).mean(axis=(1, 3)).reshape(-1, 4)[:count, :3].reshape(-1, 6, 3)
if not np.isfinite(vals).all() or vals.max() <= 0:
    raise ValueError('empty or nonfinite probes')
np.save(CACHE / 'probes.npy', vals)
np.save(CACHE / 'centres.npy', centres)
log('done')
