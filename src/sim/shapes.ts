import { add, along, clamp, compose, distance, dot, rotate, scale, sub, toWorld, unit, v3 } from './math.ts'
import type { Pose, V3 } from './math.ts'
import { solid } from './pieces.ts'
import type { Block, Piece } from './types.ts'

type Triple<T> = [T, T, T]

export interface Shape {
  block: Block
  center: V3
  axes: Triple<V3>
  half: Triple<number>
  low: V3
  high: V3
  up: number
  level: number
}

export interface Hit {
  y: number
  shape: Shape
}

interface Span {
  bottom: number
  top: number
}

export interface Face {
  shape: Shape
  center: V3
  normal: V3
  u: V3
  v: V3
  hu: number
  hv: number
  depth: number
}

export interface Flat {
  x: number
  z: number
}

export const WALKABLE = 0.8

export function shapeOf(block: Block, pose: Pose): Shape {
  const axes: Triple<V3> = [rotate(pose.q, v3(1, 0, 0)), rotate(pose.q, v3(0, 1, 0)), rotate(pose.q, v3(0, 0, 1))]
  const size = scale(sub(block.max, block.min), 0.5)
  const half: Triple<number> = [size.x, size.y, size.z]
  const center = toWorld(pose, scale(add(block.min, block.max), 0.5))
  const extent = v3()
  let up = 0
  for (let i = 0; i < 3; i++) {
    extent.x += Math.abs(axes[i].x) * half[i]
    extent.y += Math.abs(axes[i].y) * half[i]
    extent.z += Math.abs(axes[i].z) * half[i]
    if (Math.abs(axes[i].y) > Math.abs(axes[up].y) + 1e-6) up = i
  }
  return {
    block,
    center,
    axes,
    half,
    low: sub(center, extent),
    high: add(center, extent),
    up,
    level: Math.abs(axes[up].y),
  }
}

export function shapesIn(pieces: readonly Piece[], frame?: Pose, near?: V3, radius = Infinity): Shape[] {
  const out: Shape[] = []
  for (const piece of pieces) {
    if (!solid(piece)) continue
    const pose = frame ? compose(frame, piece.pose) : piece.pose
    if (near && distance(toWorld(pose, piece.center), near) > radius + piece.reach) continue
    for (const block of piece.blocks) out.push(shapeOf(block, pose))
  }
  return out
}

export function span(shape: Shape, x: number, z: number): Span | null {
  if (x < shape.low.x || x > shape.high.x || z < shape.low.z || z > shape.high.z) return null
  let bottom = -Infinity
  let top = Infinity
  const dx = x - shape.center.x
  const dz = z - shape.center.z
  for (let i = 0; i < 3; i++) {
    const a = shape.axes[i]
    const o = a.x * dx + a.z * dz
    const h = shape.half[i]
    if (Math.abs(a.y) < 1e-7) {
      if (Math.abs(o) > h) return null
      continue
    }
    const t1 = (-h - o) / a.y
    const t2 = (h - o) / a.y
    bottom = Math.max(bottom, Math.min(t1, t2))
    top = Math.min(top, Math.max(t1, t2))
  }
  return top > bottom ? { bottom: bottom + shape.center.y, top: top + shape.center.y } : null
}

export function below(shapes: readonly Shape[], x: number, z: number, ceiling = Infinity): Hit | null {
  let best: Hit | null = null
  for (const shape of shapes) {
    if (shape.low.y > ceiling || (best && shape.high.y < best.y)) continue
    const s = span(shape, x, z)
    if (s && s.top <= ceiling && (!best || s.top > best.y)) best = { y: s.top, shape }
  }
  return best
}

export function faceOf(shape: Shape): Face {
  const i = shape.up
  const sign = shape.axes[i].y < 0 ? -1 : 1
  const normal = scale(shape.axes[i], sign)
  const j = (i + 1) % 3
  const k = (i + 2) % 3
  return {
    shape,
    normal,
    center: along(shape.center, normal, shape.half[i]),
    u: shape.axes[j],
    v: shape.axes[k],
    hu: shape.half[j],
    hv: shape.half[k],
    depth: shape.half[i] * 2,
  }
}

function onFace(face: Face, u: number, v: number): V3 {
  return along(along(face.center, face.u, u), face.v, v)
}

export function nearestOnFace(face: Face, p: V3, inset = 0): V3 {
  const r = sub(p, face.center)
  const iu = Math.max(0, face.hu - inset)
  const iv = Math.max(0, face.hv - inset)
  return onFace(face, clamp(dot(r, face.u), -iu, iu), clamp(dot(r, face.v), -iv, iv))
}

function inside(shape: Shape, p: V3, margin = 0): boolean {
  const r = sub(p, shape.center)
  for (let i = 0; i < 3; i++) if (Math.abs(dot(r, shape.axes[i])) > shape.half[i] + margin) return false
  return true
}

export function occupied(shapes: readonly Shape[], p: V3, margin = 0, except?: Shape): boolean {
  return shapes.some((s) => s !== except && inside(s, p, margin))
}

interface Footprint {
  c: Flat
  a: Flat
  b: Flat
  ha: number
  hb: number
}

function footprint(shape: Shape): Footprint {
  const j = (shape.up + 1) % 3
  const k = (shape.up + 2) % 3
  const aj = shape.axes[j]
  const ak = shape.axes[k]
  const lj = Math.hypot(aj.x, aj.z) || 1
  const lk = Math.hypot(ak.x, ak.z) || 1
  const a = { x: aj.x / lj, z: aj.z / lj }
  const side = -a.z * ak.x + a.x * ak.z < 0 ? -1 : 1
  const bulge = Math.sqrt(Math.max(0, 1 - shape.level * shape.level)) * shape.half[shape.up]
  return {
    c: { x: shape.center.x, z: shape.center.z },
    a,
    b: { x: -a.z * side, z: a.x * side },
    ha: shape.half[j] * lj + bulge * Math.sqrt(Math.max(0, 1 - lj * lj)) * 0.5,
    hb: shape.half[k] * lk + bulge * Math.sqrt(Math.max(0, 1 - lk * lk)) * 0.5,
  }
}

function closest(shape: Shape, x: number, z: number): Flat {
  const f = footprint(shape)
  const dx = x - f.c.x
  const dz = z - f.c.z
  const u = clamp(dx * f.a.x + dz * f.a.z, -f.ha + 1e-3, f.ha - 1e-3)
  const v = clamp(dx * f.b.x + dz * f.b.z, -f.hb + 1e-3, f.hb - 1e-3)
  return { x: f.c.x + f.a.x * u + f.b.x * v, z: f.c.z + f.a.z * u + f.b.z * v }
}

interface Body {
  radius: number
  step: number
  height: number
}
export const BODY: Body = { radius: 0.27, step: 0.38, height: 1.75 }

export function slide(shapes: readonly Shape[], to: Flat, y: number, body: Body = BODY): Flat {
  let { x, z } = to
  for (let pass = 0; pass < 3; pass++) {
    let moved = false
    for (const shape of shapes) {
      const r = body.radius
      if (x < shape.low.x - r || x > shape.high.x + r || z < shape.low.z - r || z > shape.high.z + r) continue
      if (shape.high.y <= y + body.step || shape.low.y > y + body.height) continue
      const n = closest(shape, x, z)
      let dx = x - n.x
      let dz = z - n.z
      const d = Math.hypot(dx, dz)
      if (d >= r) continue
      const s = span(shape, n.x, n.z) ?? { bottom: shape.low.y, top: shape.high.y }
      if (s.top <= y + body.step || s.bottom > y + body.height) continue
      moved = true
      if (d > 2e-3) {
        x = n.x + (dx / d) * r
        z = n.z + (dz / d) * r
        continue
      }
      const f = footprint(shape)
      const u = (x - f.c.x) * f.a.x + (z - f.c.z) * f.a.z
      const v = (x - f.c.x) * f.b.x + (z - f.c.z) * f.b.z
      const outU = f.ha - Math.abs(u)
      const outV = f.hb - Math.abs(v)
      const dir = outU < outV ? f.a : f.b
      const sign = (outU < outV ? u : v) < 0 ? -1 : 1
      const push = Math.min(outU, outV) + r
      dx = dir.x * sign
      dz = dir.z * sign
      x += dx * push
      z += dz * push
    }
    if (!moved) break
  }
  return { x, z }
}

export function clear(shapes: readonly Shape[], from: V3, to: V3, except?: Shape): number {
  const d = sub(to, from)
  let first = 1
  for (const shape of shapes) {
    if (shape === except) continue
    const o = sub(from, shape.center)
    let t0 = 0
    let t1 = first
    for (let i = 0; i < 3 && t0 <= t1; i++) {
      const a = shape.axes[i]
      const s = dot(o, a)
      const m = dot(d, a)
      const h = shape.half[i]
      if (Math.abs(m) < 1e-9) {
        if (Math.abs(s) > h) t0 = 2
        continue
      }
      const p = (-h - s) / m
      const q = (h - s) / m
      t0 = Math.max(t0, Math.min(p, q))
      t1 = Math.min(t1, Math.max(p, q))
    }
    if (t0 <= t1) first = t0
  }
  return first
}

export function edgesOf(face: Face): Edge[] {
  const out: Edge[] = []
  for (const [n, t, hn, ht] of [
    [face.u, face.v, face.hu, face.hv],
    [face.v, face.u, face.hv, face.hu],
  ] as const)
    for (const sign of [1, -1]) {
      const out3 = scale(n, sign)
      const flatOut = unit(v3(out3.x, 0, out3.z))
      out.push({ face, middle: along(face.center, out3, hn), out: out3, flatOut, side: t, half: ht, depth: hn * 2 })
    }
  return out
}

export interface Edge {
  face: Face
  middle: V3
  out: V3
  flatOut: V3
  side: V3
  half: number
  depth: number
}

export const onEdge = (edge: Edge, p: V3, inset = 0.45): V3 => {
  const room = Math.max(0, edge.half - inset)
  return along(edge.middle, edge.side, clamp(dot(sub(p, edge.middle), edge.side), -room, room))
}
