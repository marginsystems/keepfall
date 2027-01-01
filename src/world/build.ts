import type { PieceSpec } from '../sim/types.ts'
import { SEA } from '../sim/pieces.ts'
import { createAtlas } from './atlas.ts'
import { dress } from './dress.ts'
import { createMesher } from './mesh.ts'
import type { Chart, Layer, Surface } from './mesh.ts'
import { scenery } from './scenery.ts'
import type { Scenery } from './scenery.ts'

export interface Part {
  surface: Surface
  position: Float32Array
  normal: Float32Array
  uv: Float32Array
  light: Float32Array | null
  index: Uint32Array
}

export interface Built {
  fixed: Part[]
  moving: Map<number, Part[]>
  scenery: Scenery
  density: number
  stamp: string
}

const moves = (p: PieceSpec): boolean => p.joint !== undefined || p.shed !== undefined

function part(l: Layer, light: Float32Array | null): Part {
  return {
    surface: l.surface,
    position: new Float32Array(l.position),
    normal: new Float32Array(l.normal),
    uv: new Float32Array(l.uv),
    light,
    index: new Uint32Array(l.index),
  }
}

function stampOf(parts: Part[]): string {
  let h = 2166136261
  for (const p of parts)
    for (const arr of [p.position, p.light ?? p.uv])
      for (let i = 0; i < arr.length; i += 7) h = Math.imul(h ^ Math.round(arr[i] * 100), 16777619)
  return (h >>> 0).toString(16)
}

export function buildWorld(pieces: PieceSpec[]): Built {
  const charts: Chart[] = []
  const fixed = createMesher(charts)
  const still = pieces.filter((p) => !moves(p))
  const joined = (x: number) => (z: number, y: number) =>
    still.some((p) =>
      p.blocks.some(
        (b) =>
          x > b.min.x + p.at.x &&
          x < b.max.x + p.at.x &&
          z > b.min.z + p.at.z &&
          z < b.max.z + p.at.z &&
          y > b.min.y + p.at.y &&
          y < b.max.y + p.at.y,
      ),
    )
  const moving = new Map<number, Part[]>()
  pieces.forEach((p, i) => {
    if (moves(p)) {
      const m = createMesher([], 1)
      p.blocks.forEach((b, k) => dress(m, b, i * 10 + k, -Infinity, () => false))
      moving.set(
        i,
        [...m.layers.values()].map((l) => part(l, null)),
      )
    } else p.blocks.forEach((b, k) => dress(fixed, b, i * 10 + k, SEA - 4, joined((b.min.x + b.max.x) / 2)))
  })
  const around = scenery(fixed, pieces)
  const atlas = createAtlas(charts)
  const parts = [...fixed.layers.values()].map((l) => part(l, atlas.map(l)))
  return { fixed: parts, moving, scenery: around, density: atlas.density, stamp: stampOf(parts) }
}
