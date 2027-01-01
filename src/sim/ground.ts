import { inverse, v3 } from './math.ts'
import type { Pose, V3 } from './math.ts'
import { BODY, below, faceOf, shapesIn, slide, span } from './shapes.ts'
import type { Flat, Hit, Shape } from './shapes.ts'
import type { Piece } from './types.ts'

const VOID = -400
const NEAR = 16

export interface Proxy {
  block: number
  piece: number
  min: V3
  max: V3
  climb: boolean
}

export interface Ground {
  shapes: Shape[]
  proxies: Proxy[]
  refresh(carrier: Pose, near: V3): void
  hit(x: number, z: number, ceiling?: number): Hit | null
  surface(x: number, z: number, ceiling?: number): number
  normal(x: number, z: number, ceiling?: number): V3
  move(to: Flat, y: number): Flat
  wall(x: number, z: number, y: number): boolean
  shape(block: number): Shape | undefined
}

function aligned(shape: Shape): boolean {
  if (shape.level < 0.9995) return false
  const a = shape.axes[(shape.up + 1) % 3]
  return Math.max(Math.abs(a.x), Math.abs(a.z)) > 0.9995
}

export function createGround(pieces: readonly Piece[]): Ground {
  const ground: Ground = {
    shapes: [],
    proxies: [],
    refresh(carrier, near) {
      ground.shapes = shapesIn(pieces, inverse(carrier), near, NEAR)
      ground.proxies = ground.shapes.filter(aligned).map((s) => ({
        block: s.block.index,
        piece: s.block.piece,
        min: s.low,
        max: s.high,
        climb: s.block.climb !== false,
      }))
    },
    hit: (x, z, ceiling) => below(ground.shapes, x, z, ceiling),
    surface: (x, z, ceiling) => below(ground.shapes, x, z, ceiling)?.y ?? VOID,
    normal(x, z, ceiling) {
      const hit = below(ground.shapes, x, z, ceiling)
      return hit ? faceOf(hit.shape).normal : v3(0, 1, 0)
    },
    move: (to, y) => slide(ground.shapes, to, y, BODY),
    wall: (x, z, y) =>
      ground.shapes.some((s) => {
        if (s.high.y <= y + BODY.step + 0.02) return false
        const k = span(s, x, z)
        return k !== null && k.bottom < y + 0.3 && k.top > y + BODY.step + 0.02
      }),
    shape: (block) => ground.shapes.find((s) => s.block.index === block),
  }
  return ground
}
