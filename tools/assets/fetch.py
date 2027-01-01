"""Fetch the CC0 sources listed in sources.json from Poly Haven into tools/assets/cache.

Every file is checked against the size and MD5 the provider publishes.
"""
import hashlib, json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

HERE = Path(__file__).parent
CACHE = HERE / 'cache'
SOURCES = json.loads((HERE / 'sources.json').read_text())


def get(url):
    return urlopen(Request(url, headers={'User-Agent': 'keepfall-assets/1.0'}), timeout=300)


def api(kind, asset):
    with get(f'https://api.polyhaven.com/{kind}/{asset}') as r:
        return json.load(r)


def save(job):
    path, item = job
    if path.exists() and hashlib.md5(path.read_bytes()).hexdigest() == item['md5']:
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    with get(item['url']) as r:
        data = r.read()
    if len(data) != item['size'] or hashlib.md5(data).hexdigest() != item['md5']:
        raise SystemExit(f'integrity check failed: {path}')
    path.write_bytes(data)
    return path


def pick(entry):
    for ext in ('png', 'jpg'):
        if ext in entry:
            return ext, entry[ext]
    raise SystemExit('no usable image')


def main():
    sky = SOURCES['sky']['asset']
    jobs = [(CACHE / 'sky.hdr', api('files', sky)['hdri']['4k']['hdr'])]
    credits = {'sky': sky}
    for name, s in SOURCES['surfaces'].items():
        f = api('files', s['asset'])
        credits[name] = s['asset']
        for role, out in (('Diffuse', 'color'), ('nor_gl', 'normal'), ('arm', 'arm')):
            jobs.append((CACHE / name / f'{out}.jpg', f[role][s['size']]['jpg']))
    for name, m in SOURCES['models'].items():
        f = api('files', m['asset'])
        credits[name] = m['asset']
        g = f['gltf'][m['size']]['gltf']
        jobs.append((CACHE / name / 'model.gltf', g))
        for rel, item in g['include'].items():
            if '..' in rel or rel.startswith('/'):
                raise SystemExit('unexpected path')
            jobs.append((CACHE / name / rel, item))
        for part, role in m.get('alpha', {}).items():
            ext, item = pick(f[role][m['size']])
            jobs.append((CACHE / name / f'alpha_{part}.{ext}', item))
    with ThreadPoolExecutor(8) as ex:
        done = list(ex.map(save, jobs))
        info = dict(zip(credits, ex.map(lambda a: api('info', a), credits.values())))
    meta = {k: {'asset': credits[k], 'name': v['name'], 'authors': list(v.get('authors', {})), 'dimensions': v.get('dimensions')} for k, v in info.items()}
    (CACHE / 'meta.json').write_text(json.dumps(meta, indent=1))
    print(len(done), 'files', sum(p.stat().st_size for p in done) // 1_000_000, 'MB')


main()
