"""Denoises the baked atlas and reduces the probes to two directional volumes."""
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import uniform_filter

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'tools/bake/cache'
OUT = ROOT / 'public/world'
head = json.loads((CACHE / 'world.json').read_text())
Y = np.array([.2126, .7152, .0722])

rgb = np.load(CACHE / 'light.npy')
lit = (rgb.sum(-1) > 0).astype('f4')
w = uniform_filter(lit, 3)
soft = np.stack([uniform_filter(rgb[..., k] * lit, 3) for k in range(3)], -1) / np.maximum(w, 1e-3)[..., None]
rgb = np.where(lit[..., None] > 0, soft, 0)
top = float(np.percentile(rgb.max(-1)[lit > 0], 99.7))
code = np.clip(rgb / top, 0, 1)
code = np.where(code <= .0031308, code * 12.92, 1.055 * code ** (1 / 2.4) - .055)
Image.fromarray(np.rint(code[::-1] * 255).astype('uint8')).save(OUT / 'light.webp', quality=92, method=5)
print('atlas range', top, 'mean', rgb[lit > 0].mean(0), 'cover', lit.mean())

vals = np.load(CACHE / 'probes.npy').astype('f8')
centres = np.load(CACHE / 'centres.npy')
g = head['grid']
nx, ny, nz = g['counts']
inside = np.zeros(len(centres), bool)
for b in head['blocks']:
    lo, hi = np.array(b[:3]) - .1, np.array(b[3:]) + .1
    inside |= ((centres > lo) & (centres < hi)).all(1)
inside |= vals.max((1, 2)) < 1e-4
vol = vals.reshape(nz, ny, nx, 6, 3)
ok = (~inside).reshape(nz, ny, nx)
print('probes inside stone', int(inside.sum()), 'of', len(inside))
steps = [((0, 1, 0), 4.), ((1, 0, 0), 1.), ((-1, 0, 0), 1.), ((0, 0, 1), 1.), ((0, 0, -1), 1.), ((0, -1, 0), .2)]
while not ok.all():
    acc = np.zeros_like(vol)
    wt = np.zeros(ok.shape)
    for (dz, dy, dx), k in steps:
        src = np.roll(vol * ok[..., None, None], (-dz, -dy, -dx), (0, 1, 2))
        has = np.roll(ok, (-dz, -dy, -dx), (0, 1, 2)).astype(float)
        for ax, d in enumerate((dz, dy, dx)):
            if d:
                idx = [slice(None)] * 3
                idx[ax] = -1 if d > 0 else 0
                has[tuple(idx)] = 0
        acc += src * (has * k)[..., None, None]
        wt += has * k
    new = (~ok) & (wt > 0)
    vol[new] = acc[new] / wt[new][:, None, None]
    ok |= new
vals = vol.reshape(-1, 6, 3)

P, M = vals[:, ::2], vals[:, 1::2]
mean = ((P + M) / 2).mean(1)
half = (P - M) / 2
d = half @ Y
strength = np.linalg.norm(d, axis=1)
way = d / np.maximum(strength, 1e-6)[:, None]
color = np.maximum((half * way[..., None]).sum(1), 0)
ambient = mean @ Y
tint = mean.sum(0) / ambient.sum()
scale = float(max(strength.max(), color.max(), ambient.max())) * 1.001
A = np.c_[way * .5 + .5, strength / scale]
B = np.c_[color / scale, ambient / scale]
np.rint(np.clip(np.concatenate([A, B]), 0, 1) * 255).astype('u1').tofile(OUT / 'probes.bin')
print('probe scale', scale, 'ambient', np.percentile(ambient, [5, 50, 95]), 'strength', np.percentile(strength, [5, 50, 95]), 'up', way.mean(0))
json.dump({**g, 'stamp': head['stamp'], 'atlas': head['atlas'], 'texelsPerMetre': round(head['density'], 2),
           'range': round(top, 5), 'scale': round(scale, 5), 'tint': tint.round(4).tolist(),
           'open': round(float(np.percentile(vals[:, 2] @ Y, 95)), 5)}, open(OUT / 'light.json', 'w'), indent=1)
