import { add, cross, dot, length, scale, sub, unit, v3 } from '../sim/math.ts'
import type { V3 } from '../sim/math.ts'

export const SURFACES = {
  wall: 3,
  ashlar: 3,
  paving: 2.3,
  rubble: 3,
  grit: 2,
  timber: 2,
  iron: 1.5,
  rock: 11,
  roof: 2.5,
  cloth: 0.6,
  dark: 1,
} as const
export type Surface = keyof typeof SURFACES

export interface Layer {
  surface: Surface
  position: number[]
  normal: number[]
  uv: number[]
  chart: number[]
  spot: number[]
  index: number[]
}

export interface Chart {
  w: number
  h: number
  density: number
}

export interface Frame {
  origin: V3
  u: V3
  v: V3
  chart: number
}

export type Place = (p: V3) => V3

export interface Mesher {
  layers: Map<Surface, Layer>
  charts: Chart[]
  density: number
  shift: [number, number]
  place: Place | null
  turn: Place | null
  frames: Map<string, Frame> | null
  chart(w: number, h: number, density?: number): number
  poly(surface: Surface, points: V3[], normals?: V3[], frame?: Frame): void
  grid(
    surface: Surface,
    cols: number,
    rows: number,
    at: (i: number, j: number) => V3,
    uv: (i: number, j: number) => [number, number],
    size: [number, number],
    frame?: Frame,
  ): void
}

export function createMesher(charts: Chart[] = [], density = 1): Mesher {
  const layers = new Map<Surface, Layer>()
  const layer = (surface: Surface): Layer => {
    let l = layers.get(surface)
    if (!l) {
      l = { surface, position: [], normal: [], uv: [], chart: [], spot: [], index: [] }
      layers.set(surface, l)
    }
    return l
  }
  const m: Mesher = {
    layers,
    charts,
    density,
    shift: [0, 0],
    place: null,
    turn: null,
    frames: null,
    chart(w, h, d = 1) {
      if (!Number.isFinite(w + h)) throw Error('A light chart has no size')
      return charts.push({ w: Math.max(w, 0.05), h: Math.max(h, 0.05), density: d * m.density }) - 1
    },
    poly(surface, points, normals, frame) {
      const l = layer(surface)
      const n = unit(cross(sub(points[1], points[0]), sub(points[2], points[0])))
      const [u, v] = plane(n)
      const tile = SURFACES[surface]
      const f = frame ?? m.frames?.get(sideOf(n)) ?? own(m, points, u, v)
      const base = l.position.length / 3
      points.forEach((p, i) => {
        push(l, m, p, normals?.[i] ?? n, dot(p, u) / tile + m.shift[0], dot(p, v) / tile + m.shift[1], f)
      })
      for (let i = 1; i < points.length - 1; i++) l.index.push(base, base + i, base + i + 1)
    },
    grid(surface, cols, rows, at, uv, size, frame) {
      const l = layer(surface)
      const pts: V3[] = []
      for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) pts.push(at(i, j))
      const get = (i: number, j: number): V3 =>
        pts[Math.min(rows, Math.max(0, j)) * (cols + 1) + Math.min(cols, Math.max(0, i))]
      const chart = frame ? frame.chart : m.chart(size[0], size[1])
      const base = l.position.length / 3
      const tile = SURFACES[surface]
      for (let j = 0; j <= rows; j++)
        for (let i = 0; i <= cols; i++) {
          const p = get(i, j)
          let du = sub(get(i + 1, j), get(i - 1, j))
          if (length(du) < 1e-6) du = sub(get(i + 1, j + (j < rows ? 1 : -1)), get(i - 1, j + (j < rows ? 1 : -1)))
          const n = unit(cross(du, sub(get(i, j + 1), get(i, j - 1))))
          const [s, t] = uv(i, j)
          push(
            l,
            m,
            p,
            n,
            s / tile + m.shift[0],
            t / tile + m.shift[1],
            frame ?? null,
            chart,
            (i / cols) * size[0],
            (j / rows) * size[1],
          )
        }
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const a = base + j * (cols + 1) + i
          const b = a + cols + 1
          l.index.push(a, a + 1, b + 1, a, b + 1, b)
        }
    },
  }
  return m
}

function push(
  l: Layer,
  m: Mesher,
  p: V3,
  n: V3,
  s: number,
  t: number,
  f: Frame | null,
  chart = 0,
  cu = 0,
  cv = 0,
): void {
  const q = m.place ? m.place(p) : p
  const r = m.turn ? m.turn(n) : n
  l.position.push(q.x, q.y, q.z)
  l.normal.push(r.x, r.y, r.z)
  l.uv.push(s, t)
  if (f) {
    const d = sub(p, f.origin)
    const c = m.charts[f.chart]
    l.chart.push(f.chart)
    l.spot.push(Math.min(c.w, Math.max(0, dot(d, f.u))), Math.min(c.h, Math.max(0, dot(d, f.v))))
  } else {
    l.chart.push(chart)
    l.spot.push(cu, cv)
  }
}

export function plane(n: V3): [V3, V3] {
  if (Math.abs(n.y) > 0.9) return [v3(1, 0, 0), v3(0, 0, n.y > 0 ? -1 : 1)]
  const u = unit(cross(v3(0, 1, 0), n))
  return [u, cross(n, u)]
}

function own(m: Mesher, points: V3[], u: V3, v: V3): Frame {
  let u0 = Infinity
  let u1 = -Infinity
  let v0 = Infinity
  let v1 = -Infinity
  for (const p of points) {
    const a = dot(p, u)
    const b = dot(p, v)
    u0 = Math.min(u0, a)
    u1 = Math.max(u1, a)
    v0 = Math.min(v0, b)
    v1 = Math.max(v1, b)
  }
  return { origin: add(scale(u, u0), scale(v, v0)), u, v, chart: m.chart(u1 - u0, v1 - v0) }
}

const AXES: [string, V3][] = [
  ['+x', v3(1, 0, 0)],
  ['-x', v3(-1, 0, 0)],
  ['+y', v3(0, 1, 0)],
  ['-y', v3(0, -1, 0)],
  ['+z', v3(0, 0, 1)],
  ['-z', v3(0, 0, -1)],
]

function sideOf(n: V3): string {
  let best = AXES[0]
  for (const a of AXES) if (dot(a[1], n) > dot(best[1], n)) best = a
  return best[0]
}

export type Corner = [number, number, number]

export function within(m: Mesher, lo: Corner, hi: Corner, build: () => void, density = 1): void {
  const before = m.frames
  const frames = new Map<string, Frame>()
  for (const [name, n] of AXES) {
    const [u, v] = plane(n)
    const corners = [v3(...lo), v3(...hi)]
    const us = corners.map((c) => dot(c, u))
    const vs = corners.map((c) => dot(c, v))
    const u0 = Math.min(...us)
    const v0 = Math.min(...vs)
    frames.set(name, {
      origin: add(scale(u, u0), scale(v, v0)),
      u,
      v,
      chart: m.chart(Math.abs(us[1] - us[0]), Math.abs(vs[1] - vs[0]), density),
    })
  }
  m.frames = frames
  build()
  m.frames = before
}

export function placed(m: Mesher, at: V3, yaw: number, build: () => void, pitch = 0, roll = 0): void {
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const cp = Math.cos(pitch)
  const sp = Math.sin(pitch)
  const cr = Math.cos(roll)
  const sr = Math.sin(roll)
  const outerP = m.place
  const outerT = m.turn
  const turn: Place = (p) => {
    const x1 = p.x * cr - p.y * sr
    const y1 = p.x * sr + p.y * cr
    const y2 = y1 * cp - p.z * sp
    const z2 = y1 * sp + p.z * cp
    return v3(x1 * cy + z2 * sy, y2, -x1 * sy + z2 * cy)
  }
  m.turn = outerT ? (p) => outerT(turn(p)) : turn
  m.place = outerP ? (p) => outerP(add(at, turn(p))) : (p) => add(at, turn(p))
  build()
  m.place = outerP
  m.turn = outerT
}
