import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createLevel } from '../../src/sim/level.ts'
import { SEA } from '../../src/sim/pieces.ts'
import { ATLAS } from '../../src/world/atlas.ts'
import { buildWorld } from '../../src/world/build.ts'
import { GRID } from '../../src/world/grid.ts'

interface Assets {
  surfaces: Record<string, { average: number[] }>
}

const dir = 'tools/bake/cache'
mkdirSync(dir, { recursive: true })
const level = createLevel()
const world = buildWorld(level.pieces)
const assets = JSON.parse(readFileSync('public/world/assets.json', 'utf8')) as Assets
const chunks: Buffer[] = []
let size = 0
const put = (a: Float32Array | Uint32Array): number => {
  const at = size
  const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength)
  chunks.push(b)
  size += b.length
  return at
}
const parts = world.fixed.map((p) => ({
  surface: p.surface,
  albedo: assets.surfaces[p.surface]?.average ?? [0.02, 0.02, 0.02],
  count: p.position.length / 3,
  triangles: p.index.length / 3,
  position: put(p.position),
  normal: put(p.normal),
  light: put(p.light ?? p.uv),
  index: put(p.index),
}))
const solids = world.scenery.props.flatMap((p) => {
  if (!p.solid) return []
  const [w, h, d] = p.solid
  const centred = p.part === 'tower_round'
  const x0 = centred ? p.at.x - w / 2 : p.yaw ? p.at.x - w : p.at.x
  const z0 = centred ? p.at.z - d / 2 : p.at.z
  return [[x0, p.at.y, z0, x0 + w, p.at.y + h, z0 + d]]
})
const blocks = level.pieces
  .filter((p) => !p.joint && !p.shed)
  .flatMap((p) => p.blocks.map((b) => [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z]))
writeFileSync(`${dir}/world.bin`, Buffer.concat(chunks))
writeFileSync(
  `${dir}/world.json`,
  JSON.stringify({
    atlas: ATLAS,
    stamp: world.stamp,
    density: world.density,
    sea: SEA,
    grid: GRID,
    parts,
    solids,
    blocks,
  }),
)
console.log('atlas px/m', world.density.toFixed(1), 'stamp', world.stamp)
for (const p of parts) console.log(p.surface, p.triangles)
console.log(
  'moving',
  [...world.moving.values()].flat().reduce((n, p) => n + p.index.length / 3, 0),
)
