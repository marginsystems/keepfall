import { LEAP, arcAt, arcOver, flatten, grabReach, leapReach, planArc } from './flight.ts'
import type { Arc } from './flight.ts'
import { add, along, clamp, dot, flat, scale, sub, toLocal, toWorld, unit, v3 } from './math.ts'
import type { V3 } from './math.ts'
import { HANG } from './mover.ts'
import { pointVelocity, predict } from './pieces.ts'
import { LIMITS, canGrab, facingEdge } from './route.ts'
import { WALKABLE, clear, faceOf, nearestOnFace, occupied, onEdge } from './shapes.ts'
import type { Face, Shape } from './shapes.ts'
import type { Block, Piece } from './types.ts'

export interface Target {
  piece: number
  block: Block
  kind: 'land' | 'grab'
  local: V3
  inward: V3
}

export interface Aim {
  target: Target
  arc: Arc
}

export function targetPoint(target: Target, pieces: readonly Piece[], seconds = 0): V3 {
  const piece = pieces[target.piece]
  return toWorld(seconds > 0 ? predict(piece, seconds) : piece.pose, target.local)
}

function hangPoint(hold: V3, out: V3): V3 {
  return add(along(hold, out, HANG.out), v3(0, -HANG.below, 0))
}

function solve(from: V3, target: Target, pieces: readonly Piece[], pace: number, most: number): Arc | null {
  let arc = planArc(from, arrival(target, pieces), pace, most + 2) ?? planArc(from, arrival(target, pieces), pace, most)
  for (let i = 0; i < 3 && arc; i++) arc = planArc(from, arrival(target, pieces, arc.time), pace, most)
  return arc
}

function blocked(shapes: readonly Shape[], from: V3, arc: Arc, except: number): boolean {
  let last = add(from, v3(0, 0.5, 0))
  for (let i = 1; i <= 8; i++) {
    const next = add(arcAt(from, arc.velocity, (arc.time * i) / 8), v3(0, 0.5, 0))
    const others = shapes.filter((s) => s.block.piece !== except)
    if (clear(others, last, next) < 1) return true
    last = next
  }
  return false
}

function landTarget(face: Face, piece: Piece, from: V3, dir: V3): Target | null {
  const edge = facingEdge(face, from)
  const entry = onEdge(edge, along(from, dir, flat(sub(edge.middle, from))), 0.5)
  const spot = nearestOnFace(face, along(entry, dir, 1.1), 0.8)
  return {
    piece: piece.index,
    block: face.shape.block,
    kind: 'land',
    local: toLocal(piece.pose, spot),
    inward: v3(),
  }
}

function grabTarget(face: Face, piece: Piece, from: V3, dir: V3): Target | null {
  if (!canGrab(face)) return null
  const edge = facingEdge(face, from)
  if (edge.half < 0.5 || dot(edge.flatOut, dir) > -0.6) return null
  const hold = onEdge(edge, along(from, dir, flat(sub(edge.middle, from))), 0.6)
  const inward = sub(toLocal(piece.pose, along(hold, edge.out, -1)), toLocal(piece.pose, hold))
  return { piece: piece.index, block: face.shape.block, kind: 'grab', local: toLocal(piece.pose, hold), inward }
}

export function arrival(target: Target, pieces: readonly Piece[], seconds = 0): V3 {
  const at = targetPoint(target, pieces, seconds)
  if (target.kind === 'land') return at
  return hangPoint(at, scale(inwardOf(target, pieces), -1))
}

function inwardOf(target: Target, pieces: readonly Piece[]): V3 {
  const pose = pieces[target.piece].pose
  const w = sub(toWorld(pose, add(target.local, target.inward)), toWorld(pose, target.local))
  return unit(v3(w.x, 0, w.z))
}

export interface Seek {
  from: V3
  dir: V3
  pace: number
  carried: V3
  support: number
  only?: number
}

function flatter(
  from: V3,
  target: Target,
  pieces: readonly Piece[],
  shapes: readonly Shape[],
  arc: Arc,
  most: number,
): Arc {
  const low = flatten(from, arrival(target, pieces, arc.time), arc, most)
  if (low.time > arc.time - 0.01) return arc
  const aimed = arcOver(from, arrival(target, pieces, low.time), low.time)
  return blocked(shapes, from, aimed, target.piece) || flat(aimed.velocity) > most + 0.05 ? arc : aimed
}

export function reaim(pieces: readonly Piece[], shapes: readonly Shape[], aim: Aim, s: Seek): Aim | null {
  const { target } = aim
  const again = seek(pieces, shapes, { ...s, only: target.block.index })
  if (again?.target.kind === target.kind) return again
  const boost = Math.max(0, dot(s.carried, s.dir)) + 1
  const arc = solve(s.from, target, pieces, s.pace + boost, LEAP.most + boost)
  if (!arc || blocked(shapes, s.from, arc, target.piece)) return null
  return { target, arc: target.kind === 'land' ? flatter(s.from, target, pieces, shapes, arc, LEAP.most + boost) : arc }
}

export function seek(pieces: readonly Piece[], shapes: readonly Shape[], s: Seek): Aim | null {
  let best: Aim | null = null
  let score = Infinity
  const carried = dot(s.carried, s.dir)
  for (const shape of shapes) {
    const { block } = shape
    if (block.route === false || shape.level < WALKABLE) continue
    if (s.only !== undefined && block.index !== s.only) continue
    const piece = pieces[block.piece]
    if (block.piece === s.support) continue
    const face = faceOf(shape)
    if (Math.min(face.hu, face.hv) < 0.5) continue
    const near = nearestOnFace(face, s.from)
    const gap = flat(sub(near, s.from))
    if (gap < 0.6 || gap > LEAP.reach + 4) continue
    const toward = unit(v3(near.x - s.from.x, 0, near.z - s.from.z))
    const facing = dot(toward, s.dir)
    if (facing < 0.55) continue
    const rise = near.y - s.from.y
    const options: (Target | null)[] = []
    if (block.grab !== true && rise < 1.0 && rise > -LIMITS.drop) options.push(landTarget(face, piece, s.from, s.dir))
    if (rise > LIMITS.grabLow && rise < LIMITS.grabHigh) options.push(grabTarget(face, piece, s.from, s.dir))
    for (const target of options) {
      if (!target) continue
      const goal = arrival(target, pieces)
      if (occupied(shapes, add(goal, v3(0, 1, 0)), 0.05)) continue
      const chase = clamp(dot(pointVelocity(piece, goal), s.dir), 0, 1)
      const boost = Math.max(0, carried, chase)
      const limit = target.kind === 'grab' ? grabReach(rise, boost) : leapReach(goal.y - s.from.y, boost)
      if (flat(sub(goal, s.from)) > limit) continue
      const arc = solve(s.from, target, pieces, s.pace + boost, LEAP.most + boost)
      if (!arc) continue
      if (blocked(shapes, s.from, arc, target.piece)) continue
      const flown = target.kind === 'land' ? flatter(s.from, target, pieces, shapes, arc, LEAP.most + boost) : arc
      const cost = gap + (1 - facing) * 8 + (target.kind === 'grab' ? 1.5 : 0) + Math.abs(rise) * 0.3
      if (cost < score) {
        score = cost
        best = { target, arc: flown }
      }
      break
    }
  }
  return best
}

export function catchable(pieces: readonly Piece[], shapes: readonly Shape[], at: V3, velocity: V3): Target | null {
  const speed = flat(velocity)
  for (const shape of shapes) {
    if (shape.level < WALKABLE || shape.block.route === false) continue
    const face = faceOf(shape)
    if (!canGrab(face)) continue
    const near = nearestOnFace(face, at)
    const rise = near.y - at.y
    const gap = flat(sub(near, at))
    if (rise < 1.3 || rise > 2.35 || gap > 0.85 || gap < 0.05) continue
    const dir = speed > 1 ? unit(v3(velocity.x, 0, velocity.z)) : unit(v3(near.x - at.x, 0, near.z - at.z))
    const target = grabTarget(face, pieces[shape.block.piece], at, dir)
    if (target && !occupied(shapes, add(arrival(target, pieces), v3(0, 1.2, 0)))) return target
  }
  return null
}
