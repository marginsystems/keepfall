"""Turns the 4K sky photograph into the game's sky.

The sun disc is taken out (a live light replaces it), the sun is lifted and turned to where
sources.json wants it, and the whole sky is exposed to the irradiance given there.
sky.webp keeps all 4096 x 2048 pixels as sqrt(light / range). sky.hdr is a small copy for
reflections and for the light bake. Azimuth is measured from +X towards +Z.
"""
import json, math, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, gaussian_filter

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
from hdr import read_hdr

OUT = HERE / '../../public/world'
cfg = json.loads((HERE / 'sources.json').read_text())['sky']
Y = np.array([.2126, .7152, .0722])

a = read_hdr(HERE / 'cache/sky.hdr')
H, W, _ = a.shape
assert (W, H) == (4096, 2048)
th = (np.arange(H) + .5) / H * np.pi
ph = ((np.arange(W) + .5) / W - .5) * 2 * np.pi
dw = (np.pi / H) * (2 * np.pi / W) * np.sin(th)[:, None]

lum = a[:H // 2].mean(-1)
y, x = np.unravel_index(lum.argmax(), lum.shape)
el, az = np.pi / 2 - th[y], ph[x]
sun = np.array([np.cos(el) * np.cos(az), np.sin(el), np.cos(el) * np.sin(az)])
d = np.stack([np.sin(th)[:, None] * np.cos(ph), np.repeat(np.cos(th)[:, None], W, 1), np.sin(th)[:, None] * np.sin(ph)], -1)
angle = np.degrees(np.arccos(np.clip(d @ sun, -1, 1)))
del d
ring = [(r, np.median(a[(angle > r - .15) & (angle < r + .15)], 0)) for r in np.arange(3, 8, .5)]
r = np.array([q[0] for q in ring]); v = np.array([q[1] for q in ring])
fits = [np.polyfit(np.log(r), np.log(v[:, k]), 1) for k in range(3)]
halo = np.stack([np.exp(np.polyval(f, np.log(np.maximum(angle, 1.2)))) for f in fits], -1)
soft = np.clip((angle - 3) / 1.0, 0, 1)[..., None]
sky = a * soft + np.minimum(a, halo) * (1 - soft)

up = np.degrees(np.pi / 2 - th)
to = cfg['elevation']
was = np.degrees(el)
lift = np.where(up <= 0, up, np.where(up < to, up * was / to, was + (up - to) * (90 - was) / (90 - to)))
rows = (90 - lift) / 180 * H - .5
grid = [np.repeat(np.clip(rows, 0, H - 1)[:, None], W, 1), np.repeat(np.arange(W, dtype=float)[None], H, 0)]
sky = np.stack([map_coordinates(sky[..., k], grid, order=1) for k in range(3)], -1)
turn = int(round((math.radians(cfg['azimuth']) - az) / (2 * np.pi) * W))
sky = np.roll(sky, turn, 1)
az = math.radians(cfg['azimuth']); el = math.radians(to)

above = (np.cos(th)[:, None] > 0)
weight = (dw * np.cos(th)[:, None] * above)[..., None]
E = (sky * weight).sum((0, 1))
sky = sky * np.array(cfg['tint'])
E = (sky * weight).sum((0, 1))
sky = sky * (cfg['sky'] / (E @ Y))
E = (sky * weight).sum((0, 1))
band = (up > 1) & (up < 6)
horizon = sky[band].mean(0)
haze = horizon.mean(0)

# Below the horizon the photograph is a mirror of the sky. Fade it into a calm sea tone.
sea = np.array([.05, .09, .11]) * (E @ Y)
fade = np.clip(-up / 12, 0, 1)[:, None, None]
sky = sky * (1 - fade) + sea * fade

R = 8.0
code = np.sqrt(np.clip(sky / R, 0, 1))
rng = np.random.default_rng(1)
code = np.clip(np.rint(code * 255 + rng.uniform(-.5, .5, code.shape)), 0, 255).astype(np.uint8)
OUT.mkdir(parents=True, exist_ok=True)
Image.fromarray(code).save(OUT / 'sky.webp', quality=95, method=5)

small = sky.reshape(H // 8, 8, W // 8, 8, 3).mean((1, 3))
small = np.stack([gaussian_filter(small[..., k], .7, mode=('nearest', 'wrap')) for k in range(3)], -1)


def write_hdr(path, img):
    m = img.max(-1)
    mant, ex = np.frexp(m)
    s = np.where(m > 1e-32, mant * 256 / np.maximum(m, 1e-32), 0)
    rgbe = np.concatenate([(img * s[..., None]).astype(np.uint8), np.where(m > 1e-32, ex + 128, 0)[..., None].astype(np.uint8)], -1)
    with open(path, 'wb') as f:
        f.write(f'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y {img.shape[0]} +X {img.shape[1]}\n'.encode())
        f.write(rgbe.tobytes())


write_hdr(OUT / 'sky.hdr', small)
c = np.array(cfg['sun'])
strength = cfg['strength'] * cfg['sky']
towards = [math.cos(el) * math.cos(az), math.sin(el), math.cos(el) * math.sin(az)]
json.dump({
    'asset': cfg['asset'], 'source': f'https://polyhaven.com/a/{cfg["asset"]}', 'width': W, 'height': H, 'range': R,
    'sun': [round(t, 5) for t in towards], 'sunColor': cfg['sun'], 'sunEnergy': round(float(strength / (c @ Y)), 4),
    'skyIrradiance': E.round(4).tolist(), 'haze': haze.round(4).tolist(),
    'horizon': horizon.reshape(32, -1, 3).mean(1).round(4).tolist(),
}, open(OUT / 'sky.json', 'w'), indent=1)
print('measured elevation', was, 'sky', E, haze, 'clipped', float((sky > R).mean()))
