"""Packs surfaces and models from the cache into public/world."""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image

HERE = Path(__file__).parent
CACHE = HERE / 'cache'
OUT = HERE / '../../public/world'
SOURCES = json.loads((HERE / 'sources.json').read_text())
META = json.loads((CACHE / 'meta.json').read_text())
(OUT / 'surfaces').mkdir(parents=True, exist_ok=True)
(OUT / 'models').mkdir(parents=True, exist_ok=True)
only = sys.argv[1:]
record_path = OUT / 'assets.json'
record = json.loads(record_path.read_text()) if record_path.exists() else {'surfaces': {}, 'models': {}}


def linear(c):
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


for name, s in SOURCES['surfaces'].items():
    if only and name not in only:
        continue
    entry = {'asset': s['asset'], 'source': f'https://polyhaven.com/a/{s["asset"]}', 'authors': META[name]['authors'],
             'metres': round(META[name]['dimensions'][0] / 1000, 3)}
    for role, q in (('color', 90), ('normal', 92), ('arm', 88)):
        img = Image.open(CACHE / name / f'{role}.jpg').convert('RGB')
        img.save(OUT / 'surfaces' / f'{name}_{role}.webp', quality=q, method=5)
        entry['pixels'] = img.size[0]
        if role == 'color':
            px = linear(np.asarray(img.resize((128, 128)), float) / 255)
            entry['average'] = px.mean((0, 1)).round(4).tolist()
    record['surfaces'][name] = entry
    print(name, entry, flush=True)


def cli(*args):
    subprocess.run(['npx', '--yes', '@gltf-transform/cli@4', *map(str, args)], check=True, stdout=subprocess.DEVNULL)


def triangles(g):
    return sum(g['accessors'][p['indices']]['count'] // 3 for m in g['meshes'] for p in m['primitives'])


for name, m in SOURCES['models'].items():
    if only and name not in only:
        continue
    folder = CACHE / name
    g = json.loads((folder / 'model.gltf').read_text())
    before = triangles(g)
    if 'only' in m:
        keep = [i for i, n in enumerate(g['nodes']) if 'mesh' in n and any(n['name'].endswith(o) for o in m['only'])]
        for i in keep:
            g['nodes'][i].pop('translation', None)
            g['nodes'][i]['name'] = g['nodes'][i]['name'].replace(m['asset'] + '_', '')
        g['scenes'][0]['nodes'] = keep
    for part, _ in m.get('alpha', {}).items():
        mask = Image.open(next(folder.glob(f'alpha_{part}.*')))
        if mask.mode.startswith('I'):
            mask = Image.fromarray((np.asarray(mask) / 257).astype(np.uint8))
        mask = mask.convert('L')
        for mat in g['materials']:
            if part and part not in mat['name']:
                continue
            tex = g['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]
            image = g['images'][tex['source']]
            img = Image.open(folder / image['uri']).convert('RGB')
            img.putalpha(mask.resize(img.size))
            uri = image['uri'].rsplit('.', 1)[0] + '_a.png'
            img.save(folder / uri)
            image['uri'] = uri
            image['mimeType'] = 'image/png'
            mat['alphaMode'] = 'MASK'
            mat['alphaCutoff'] = .5
    for mat in g['materials']:
        mat.pop('extensions', None)
        if 'only' not in m and name not in ('ship', 'shrub'):
            mat['doubleSided'] = False
    g.pop('extensionsUsed', None)
    src = folder / 'ready.gltf'
    src.write_text(json.dumps(g))
    tmp = folder / 'step.glb'
    out = OUT / 'models' / f'{name}.glb'
    cli('prune', src, tmp)
    if 'keep' in m:
        cli('weld', tmp, tmp)
        cli('simplify', tmp, tmp, '--ratio', m['keep'], '--error', 0.02)
    if 'only' not in m and name != 'shrub':
        cli('flatten', tmp, tmp)
        cli('join', tmp, tmp)
    cli('webp', tmp, tmp, '--quality', 90)
    cli('meshopt', tmp, out, '--level', 'medium')
    raw = out.read_bytes()
    head = json.loads(raw[20:20 + int.from_bytes(raw[12:16], 'little')])
    record['models'][name] = {'asset': m['asset'], 'source': f'https://polyhaven.com/a/{m["asset"]}', 'authors': META[name]['authors'],
                              'trianglesBefore': before, 'triangles': triangles(head), 'bytes': len(raw)}
    print(name, record['models'][name], flush=True)

record['sky'] = {'asset': META['sky']['asset'], 'source': f'https://polyhaven.com/a/{META["sky"]["asset"]}', 'authors': META['sky']['authors']}
record_path.write_text(json.dumps(record, indent=1) + '\n')
