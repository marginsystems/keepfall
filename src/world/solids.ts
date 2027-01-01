import { add, cross, length, scale, sub, unit, v3 } from '../sim/math.ts'
import type { V3 } from '../sim/math.ts'
import { plane } from './mesh.ts'
import type { Corner as P, Frame, Mesher, Surface } from './mesh.ts'

const vec = (p: P): V3 => v3(p[0], p[1], p[2])

interface BlockLook {
  top?: Surface
  bevel?: number
  skip?: string
  rough?: number
}

const FACES: [string, number, number][] = [
  ['+x', 0, 1],
  ['-x', 0, -1],
  ['+y', 1, 1],
  ['-y', 1, -1],
  ['+z', 2, 1],
  ['-z', 2, -1],
]

function corners(lo: P, hi: P, axis: number, sign: number, inset: number): P[] {
  const a = (axis + 1) % 3
  const b = (axis + 2) % 3
  const at = (i: number, j: number): P => {
    const p: P = [0, 0, 0]
    p[axis] = sign > 0 ? hi[axis] : lo[axis]
    p[a] = i ? hi[a] - inset : lo[a] + inset
    p[b] = j ? hi[b] - inset : lo[b] + inset
    return p
  }
  const q = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)]
  return sign > 0 ? q : q.reverse()
}

function hash(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453
  return s - Math.floor(s)
}

export function block(m: Mesher, surface: Surface, lo: P, hi: P, look: BlockLook = {}): void {
  const size = Math.min(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])
  const e = Math.min(look.bevel ?? 0, size * 0.3)
  const rough = look.rough ?? 0
  const put = (p: P): V3 =>
    rough
      ? v3(
          p[0] + (hash(p[0], p[1], p[2]) - 0.5) * rough,
          p[1] + (hash(p[1], p[2], p[0]) - 0.5) * rough,
          p[2] + (hash(p[2], p[0], p[1]) - 0.5) * rough,
        )
      : vec(p)
  const skip = look.skip ?? ''
  const frames = new Map<string, Frame>()
  for (const [name, axis, sign] of FACES) {
    if (skip.includes(name)) continue
    const pts = corners(lo, hi, axis, sign, e).map(put)
    const n: P = [0, 0, 0]
    n[axis] = sign
    let frame = m.frames?.get(name)
    if (!frame && e > 0) {
      const [u, v] = plane(vec(n))
      const full = corners(lo, hi, axis, sign, 0).map(vec)
      const us = full.map((c) => c.x * u.x + c.y * u.y + c.z * u.z)
      const vs = full.map((c) => c.x * v.x + c.y * v.y + c.z * v.z)
      const u0 = Math.min(...us)
      const v0 = Math.min(...vs)
      frame = {
        origin: add(scale(u, u0), scale(v, v0)),
        u,
        v,
        chart: m.chart(Math.max(...us) - u0, Math.max(...vs) - v0),
      }
    }
    if (frame) frames.set(name, frame)
    m.poly(name === '+y' && look.top ? look.top : surface, pts, undefined, frame)
  }
  if (e <= 0) return
  const c: P = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2]
  const emit = (pts: P[], owner: string): void => {
    let q = pts.map(put)
    const mid = scale(q.reduce(add, v3()), 1 / q.length)
    const n = cross(sub(q[1], q[0]), sub(q[2], q[0]))
    const out = sub(mid, vec(c))
    if (n.x * out.x + n.y * out.y + n.z * out.z < 0) q = q.reverse()
    const frame = frames.get(owner) ?? [...frames.values()][0]
    m.poly(surface, q, undefined, frame)
  }
  const on = (s: P, axis: number): P => {
    const p: P = [0, 0, 0]
    for (let k = 0; k < 3; k++) {
      const inset = k === axis ? 0 : e
      p[k] = s[k] > 0 ? hi[k] - inset : lo[k] + inset
    }
    return p
  }
  const nameOf = (axis: number, sign: number): string => (sign > 0 ? '+' : '-') + 'xyz'[axis]
  for (let k = 0; k < 3; k++) {
    const a = (k + 1) % 3
    const b = (k + 2) % 3
    for (const sa of [-1, 1])
      for (const sb of [-1, 1]) {
        if (skip.includes(nameOf(a, sa)) && skip.includes(nameOf(b, sb))) continue
        const s0: P = [0, 0, 0]
        const s1: P = [0, 0, 0]
        s0[a] = s1[a] = sa
        s0[b] = s1[b] = sb
        s0[k] = -1
        s1[k] = 1
        const owner = frames.has(nameOf(a, sa)) && a !== 1 ? nameOf(a, sa) : nameOf(b, sb)
        emit([on(s0, a), on(s1, a), on(s1, b), on(s0, b)], frames.has(owner) ? owner : nameOf(a, sa))
      }
  }
  for (const x of [-1, 1])
    for (const y of [-1, 1])
      for (const z of [-1, 1]) {
        const s: P = [x, y, z]
        emit([on(s, 0), on(s, 1), on(s, 2)], nameOf(0, x))
      }
}

export function beam(m: Mesher, surface: Surface, from: V3, to: V3, w: number, h = w, bevel = 0.02): void {
  const d = sub(to, from)
  const len = length(d)
  const f = scale(d, 1 / len)
  const side = unit(cross(Math.abs(f.y) > 0.95 ? v3(0, 0, 1) : v3(0, 1, 0), f))
  const up = cross(f, side)
  const outerP = m.place
  const outerT = m.turn
  const turn = (p: V3): V3 => add(add(scale(side, p.x), scale(up, p.y)), scale(f, p.z))
  m.turn = outerT ? (p) => outerT(turn(p)) : turn
  m.place = outerP ? (p) => outerP(add(from, turn(p))) : (p) => add(from, turn(p))
  const frames = m.frames
  m.frames = null
  block(m, surface, [-w / 2, -h / 2, 0], [w / 2, h / 2, len], { bevel })
  m.frames = frames
  m.place = outerP
  m.turn = outerT
}

export function lathe(
  m: Mesher,
  surface: Surface,
  at: V3,
  profile: [number, number][],
  sides = 16,
  from = 0,
  sweep = Math.PI * 2,
): void {
  const run = [0]
  for (let j = 1; j < profile.length; j++)
    run.push(run[j - 1] + Math.hypot(profile[j][0] - profile[j - 1][0], profile[j][1] - profile[j - 1][1]))
  const r = Math.max(...profile.map((p) => p[0]))
  const around = r * sweep
  m.grid(
    surface,
    sides,
    profile.length - 1,
    (i, j) => {
      const a = from + (i / sides) * sweep
      return v3(at.x + Math.sin(a) * profile[j][0], at.y + profile[j][1], at.z + Math.cos(a) * profile[j][0])
    },
    (i, j) => [(i / sides) * around, run[j]],
    [around, run[run.length - 1]],
  )
}

export function prism(m: Mesher, surface: Surface, outline: [number, number][], z0: number, z1: number): void {
  let area = 0
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length]
    area += p[0] * q[1] - q[0] * p[1]
  })
  const o = area < 0 ? [...outline].reverse() : outline
  const front = o.map(([x, y]) => v3(x, y, z1))
  const back = o.map(([x, y]) => v3(x, y, z0))
  m.poly(surface, front)
  m.poly(surface, [...back].reverse())
  o.forEach((_, i) => {
    const k = (i + 1) % o.length
    m.poly(surface, [back[i], back[k], front[k], front[i]])
  })
}

export function arch(
  m: Mesher,
  surface: Surface,
  x: number,
  spring: number,
  r: number,
  top: number,
  z0: number,
  z1: number,
  steps = 12,
): void {
  const ring = (i: number): [number, number] => {
    const a = Math.PI - (i / steps) * Math.PI
    return [x + Math.cos(a) * r, spring + Math.sin(a) * r]
  }
  for (let i = 0; i < steps; i++) {
    const [ax, ay] = ring(i)
    const [bx, by] = ring(i + 1)
    m.poly(surface, [v3(ax, ay, z1), v3(bx, by, z1), v3(bx, top, z1), v3(ax, top, z1)])
    m.poly(surface, [v3(bx, by, z0), v3(ax, ay, z0), v3(ax, top, z0), v3(bx, top, z0)])
  }
  m.grid(
    surface,
    steps,
    1,
    (i, j) => {
      const [px, py] = ring(i)
      return v3(px, py, j ? z1 : z0)
    },
    (i, j) => [(i / steps) * Math.PI * r, j * (z1 - z0)],
    [Math.PI * r, z1 - z0],
  )
}

export function voussoirs(
  m: Mesher,
  surface: Surface,
  x: number,
  spring: number,
  r: number,
  thick: number,
  z0: number,
  z1: number,
  count = 11,
): void {
  for (let i = 0; i < count; i++) {
    const a0 = (i / count) * Math.PI + 0.006
    const a1 = ((i + 1) / count) * Math.PI - 0.006
    const out = r + thick * (i === (count - 1) / 2 ? 1.25 : 1)
    const pt = (a: number, d: number): [number, number] => [x + Math.cos(a) * d, spring + Math.sin(a) * d]
    prism(m, surface, [pt(a0, r), pt(a0, out), pt(a1, out), pt(a1, r)], z0, z1)
  }
}
