import { grabReach, leapReach } from './flight.ts'
import { GRAVITY, add, along, distance, dot, flat, scale, sub, unit, v3 } from './math.ts'
import type { Pose, V3 } from './math.ts'
import { HANG } from './mover.ts'
import { jointPose, pointVelocity, restPose, solid } from './pieces.ts'
import { WALKABLE, below, clear, edgesOf, faceOf, nearestOnFace, occupied, onEdge, shapeOf } from './shapes.ts'
import type { Edge, Face, Shape } from './shapes.ts'

import type { Piece } from './types.ts'

export type LinkKind = 'walk' | 'climb' | 'drop' | 'leap' | 'grab'

export interface Link {
  from: number
  to: number
  kind: LinkKind
  start: V3
  end: V3
  cost: number
}

export interface Node {
  block: number
  piece: number
  face: Face
}

export interface Graph {
  nodes: Map<number, Node>
  links: Link[]
  shapes: Shape[]
}

export const LIMITS = { walk: 0.36, climb: 3.2, drop: 4.2, touch: 0.45, grabLow: -0.6, grabHigh: 2.6, grabFace: 1.9 }

export function canGrab(face: Face): boolean {
  return face.shape.block.grab !== false && face.shape.block.climb !== false && face.depth >= LIMITS.grabFace
}

export function graphOf(pieces: readonly Piece[], skip: ReadonlySet<number> = new Set(), ahead = true): Graph {
  const shapes: Shape[] = []
  const poses = new Map<number, Pose>()
  for (const piece of pieces) {
    if (!solid(piece) || skip.has(piece.index)) continue
    const pose = ahead ? restPose(piece) : piece.pose
    poses.set(piece.index, pose)
    for (const block of piece.blocks) shapes.push(shapeOf(block, pose))
  }
  const nodes = new Map<number, Node>()
  for (const shape of shapes) {
    if (shape.block.route === false || shape.level < WALKABLE) continue
    const face = faceOf(shape)
    if (Math.min(face.hu, face.hv) < 0.5) continue
    nodes.set(shape.block.index, { block: shape.block.index, piece: shape.block.piece, face })
  }
  const links: Link[] = []
  const list = [...nodes.values()]
  for (const a of list)
    for (const b of list) {
      if (a === b) continue
      const sa = a.face.shape
      const sb = b.face.shape
      const gx = Math.max(0, sa.low.x - sb.high.x, sb.low.x - sa.high.x)
      const gz = Math.max(0, sa.low.z - sb.high.z, sb.low.z - sa.high.z)
      const swings = ahead && (swingOf(pieces[a.piece]) > 0 || swingOf(pieces[b.piece]) > 0)
      const range = swings ? 20 : 11
      if (gx > range || gz > range) continue
      const link = swings ? swung(a, b, shapes, pieces) : connect(a, b, shapes, pieces)
      if (link) links.push(link)
    }
  return { nodes, links, shapes }
}

function swingOf(piece: Piece): number {
  const joint = piece.spec.joint
  if (!joint || joint.kind !== 'swing' || piece.phase !== 'loose') return 0
  return Math.max(Math.abs(joint.start ?? 0), Math.abs(piece.angle))
}

function swung(a: Node, b: Node, shapes: Shape[], pieces: readonly Piece[]): Link | null {
  const pa = pieces[a.piece]
  const pb = pieces[b.piece]
  const from = swingOf(pa) > 0
  if (from && swingOf(pb) > 0) return null
  const mover = from ? pa : pb
  const amp = swingOf(mover)
  const joint = mover.spec.joint
  if (!amp || !joint) return null
  const node = from ? a : b
  const other = from ? b : a
  let best: Link | null = null
  const rest = shapes.filter((s) => s.block.piece !== mover.index)
  const arm = distance(joint.pivot, mover.center)
  for (const share of [-0.8, -0.5, -0.25, 0, 0.25, 0.5, 0.8]) {
    const pose = jointPose(mover.home, joint, share * amp)
    const moved: Node = { ...node, face: faceOf(shapeOf(node.face.shape.block, pose)) }
    const speed = Math.sqrt(2 * GRAVITY * arm * (Math.cos(share * amp) - Math.cos(amp)))
    const link = from ? connect(moved, other, rest, pieces, 0.3, speed) : connect(other, moved, rest, pieces, 0.5, 0)
    if (link && (!best || link.cost < best.cost)) best = link
  }
  return best
}

function crossing(a: Face, b: Face): [V3, V3] {
  let p = nearestOnFace(a, b.center)
  let q = nearestOnFace(b, p)
  for (let i = 0; i < 3; i++) {
    p = nearestOnFace(a, q)
    q = nearestOnFace(b, p)
  }
  const middle = scale(add(a.center, b.center), 0.5)
  let p2 = nearestOnFace(a, nearestOnFace(b, middle, 1.4), 1.4)
  let q2 = nearestOnFace(b, p2, 1.4)
  for (let i = 0; i < 2; i++) {
    p2 = nearestOnFace(a, q2, 1.4)
    q2 = nearestOnFace(b, p2, 1.4)
  }
  p2 = nearestOnFace(a, q2)
  q2 = nearestOnFace(b, p2)
  return distance(p2, q2) <= distance(p, q) + 0.05 ? [p2, q2] : [p, q]
}

export function facingEdge(face: Face, from: V3): Edge {
  let best = edgesOf(face)[0]
  let score = -Infinity
  for (const edge of edgesOf(face)) {
    const toward = unit(v3(from.x - edge.middle.x, 0, from.z - edge.middle.z))
    const s = dot(toward, edge.flatOut) * 2 - flat(sub(onEdge(edge, from), from)) * 0.2
    if (s > score) {
      score = s
      best = edge
    }
  }
  return best
}

function open(shapes: Shape[], at: V3, face: Face): boolean {
  return !occupied(shapes, add(at, v3(0, 0.9, 0)), 0.1, face.shape)
}

function connect(a: Node, b: Node, shapes: Shape[], pieces: readonly Piece[], slack = 0, push?: number): Link | null {
  const [p, q] = crossing(a.face, b.face)
  const gap = flat(sub(q, p))
  const rise = q.y - p.y
  const make = (kind: LinkKind, start: V3, end: V3, extra: number): Link => ({
    from: a.block,
    to: b.block,
    kind,
    start,
    end,
    cost: distance(a.face.center, start) + distance(start, end) + extra,
  })
  const same = a.piece === b.piece
  if (gap <= LIMITS.touch) {
    const dir = unit(v3(b.face.center.x - a.face.center.x, 0, b.face.center.z - a.face.center.z))
    const start = nearestOnFace(a.face, along(p, dir, -0.6), 0.3)
    const end = nearestOnFace(b.face, along(q, dir, 0.8), 0.3)
    const top = below(shapes, end.x, end.z)
    if (top && top.y > end.y + 0.4) return null
    if (Math.abs(rise) <= LIMITS.walk) return make('walk', start, end, 0)
    if (rise > 0) {
      if (rise > LIMITS.climb || b.face.shape.block.climb === false) return null
      return make('climb', start, end, 1 + rise)
    }
    return -rise <= LIMITS.drop ? make('drop', start, end, 0.5) : null
  }
  if (same && gap < 1) return null
  const carried = push ?? Math.max(0, dot(pointVelocity(pieces[a.piece], p), unit(v3(q.x - p.x, 0, q.z - p.z))))
  const start = nearestOnFace(a.face, p, 0.35)
  const end = nearestOnFace(b.face, q, 0.9)
  if (!open(shapes, end, b.face)) return null
  const lift = v3(0, 1.2, 0)
  if (clear(shapes, add(start, lift), add(end, lift), b.face.shape) < 1) return null
  if (
    b.face.shape.block.grab !== true &&
    rise < 1 &&
    rise >= -LIMITS.drop &&
    gap + 1.9 <= leapReach(rise, carried) + slack
  )
    return make('leap', start, end, 2 + gap)
  if (canGrab(b.face) && rise >= LIMITS.grabLow && rise <= LIMITS.grabHigh) {
    const edge = facingEdge(b.face, p)
    const hold = onEdge(edge, p)
    const hang = along(hold, edge.flatOut, HANG.out)
    const reach = flat(sub(hang, start))
    if (reach + 0.4 <= grabReach(rise, carried) + slack && !occupied(shapes, add(hang, v3(0, -1, 0))))
      return make('grab', start, hold, 4 + gap)
  }
  return null
}

export function path(graph: Graph, from: number, goal: ReadonlySet<number>): Link[] | null {
  if (goal.has(from)) return []
  const cost = new Map<number, number>([[from, 0]])
  const via = new Map<number, Link>()
  const open = new Set([from])
  while (open.size) {
    let here = -1
    let best = Infinity
    for (const n of open) {
      const c = cost.get(n) ?? Infinity
      if (c < best) {
        best = c
        here = n
      }
    }
    open.delete(here)
    if (goal.has(here)) {
      const out: Link[] = []
      for (let l = via.get(here); l; l = via.get(l.from)) out.unshift(l)
      return out
    }
    for (const link of graph.links) {
      if (link.from !== here) continue
      const c = best + link.cost
      if (c < (cost.get(link.to) ?? Infinity)) {
        cost.set(link.to, c)
        via.set(link.to, link)
        open.add(link.to)
      }
    }
  }
  return null
}
