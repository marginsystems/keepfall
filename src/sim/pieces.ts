import {
  GRAVITY,
  STEP,
  add,
  along,
  axisAngle,
  clamp,
  compose,
  cross,
  dot,
  fromSpin,
  invert,
  length,
  multiply,
  normalize,
  rotate,
  scale,
  sub,
  toLocal,
  toWorld,
  turn,
  unit,
  v3,
} from './math.ts'
import type { Pose, V3 } from './math.ts'
import type { Block, JointSpec, Piece, PieceSpec, SimEvent } from './types.ts'

export const SEA = -32
const HERO_MASS = 80
const DOWN = v3(0, -GRAVITY, 0)

export function jointPose(home: Pose, joint: JointSpec, angle: number): Pose {
  const axis = unit(joint.axis)
  if (joint.kind === 'slide') return compose(home, { p: scale(axis, angle), q: { x: 0, y: 0, z: 0, w: 1 } })
  const q = axisAngle(axis, angle)
  const p = sub(joint.pivot, rotate(q, joint.pivot))
  if (joint.kind === 'swing') {
    const arm = joint.center ?? v3()
    const moved = sub(add(p, rotate(q, arm)), arm)
    return compose(home, { p: moved, q: { x: 0, y: 0, z: 0, w: 1 } })
  }
  return compose(home, { p, q })
}

function measure(blocks: Block[]): { center: V3; reach: number; spread: number } {
  let volume = 0
  let sum = v3()
  let spread = 0
  for (const b of blocks) {
    const size = sub(b.max, b.min)
    const v = size.x * size.y * size.z
    volume += v
    sum = along(sum, scale(add(b.min, b.max), 0.5), v)
    spread += (v * dot(size, size)) / 12
  }
  const center = scale(sum, 1 / volume)
  let reach = 0
  for (const b of blocks)
    for (let i = 0; i < 8; i++) {
      const c = v3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z)
      reach = Math.max(reach, length(sub(c, center)))
    }
  return { center, reach, spread: spread / volume }
}

function armOf(joint: JointSpec, point: V3): V3 {
  const axis = unit(joint.axis)
  const r = sub(point, joint.pivot)
  return along(r, axis, -dot(r, axis))
}

export function createPieces(specs: PieceSpec[]): Piece[] {
  let count = 0
  return specs.map((given, index) => {
    const blocks = given.blocks.map((b) => ({ ...b, index: count++, piece: index }))
    const { center, reach, spread } = measure(blocks)
    const home: Pose = { p: given.at, q: turn(given.yaw ?? 0) }
    const middle = given.joint?.center ?? center
    const joint = given.joint && { ...given.joint, center: middle }
    const spec = joint ? { ...given, joint } : given
    const angle = joint?.start ?? 0
    const pose = joint ? jointPose(home, joint, angle) : home
    let inertia = joint?.mass ?? 1
    if (joint && joint.kind !== 'slide') {
      const r = armOf(joint, middle)
      inertia = joint.mass * (dot(r, r) + (joint.kind === 'hinge' ? spread : 0.05))
    }
    return {
      index,
      id: spec.id,
      spec,
      blocks,
      home,
      pose,
      before: pose,
      phase: joint?.free ? 'loose' : 'held',
      angle,
      rate: joint?.free ? (joint.kick ?? 0) : 0,
      velocity: v3(),
      spin: v3(),
      age: 0,
      load: null,
      center: middle,
      inertia,
      reach,
    }
  })
}

function effort(piece: Piece, joint: JointSpec, point: V3, force: V3): number {
  const axis = unit(joint.axis)
  const f = rotate(invert(piece.home.q), force)
  if (joint.kind === 'slide') return dot(f, axis)
  const r = rotate(axisAngle(axis, piece.angle), armOf(joint, point))
  return dot(cross(r, f), axis)
}

function acceleration(piece: Piece, joint: JointSpec): number {
  let total = effort(piece, joint, piece.center, scale(DOWN, joint.mass))
  let inertia = piece.inertia
  if (piece.load) {
    const weight = HERO_MASS * (joint.load ?? 1)
    total += effort(piece, joint, piece.load, scale(DOWN, weight))
    if (joint.kind === 'slide') inertia += weight
    else {
      const r = armOf(joint, piece.load)
      inertia += weight * dot(r, r)
    }
  }
  if (joint.spring) total += joint.spring.stiffness * (joint.spring.rest - piece.angle) * piece.inertia
  total -= joint.damping * piece.rate * piece.inertia
  if (joint.drive) {
    const pull = (GRAVITY * joint.mass * length(armOf(joint, piece.center))) / piece.inertia
    const now = Math.acos(clamp(Math.cos(piece.angle) - (piece.rate * piece.rate) / (2 * pull), -1, 1))
    const want = Math.abs(joint.start ?? joint.max)
    total += Math.sign(piece.rate || 1) * joint.drive * clamp((want - now) * 20, -1, 1) * piece.inertia
  }
  return total / inertia
}

export function release(piece: Piece, events: SimEvent[]): void {
  const joint = piece.spec.joint
  if (!joint || piece.phase !== 'held') return
  piece.phase = 'loose'
  piece.rate = joint.kick ?? 0
  piece.age = 0
  events.push({ type: 'crack', piece: piece.index, at: toWorld(piece.pose, piece.center) })
}

export function drop(piece: Piece, events: SimEvent[]): void {
  if (piece.phase === 'falling' || piece.phase === 'gone') return
  const center = toWorld(piece.pose, piece.center)
  piece.velocity = pointVelocity(piece, center)
  piece.spin = add(piece.spec.shed ?? v3(), spinRate(piece))
  piece.phase = 'falling'
  piece.age = 0
  events.push({ type: 'crack', piece: piece.index, at: center })
}

function spinRate(piece: Piece): V3 {
  const joint = piece.spec.joint
  if (!joint || joint.kind !== 'hinge') return v3()
  return scale(rotate(piece.home.q, unit(joint.axis)), piece.rate)
}

export function pointVelocity(piece: Piece, world: V3): V3 {
  if (piece.phase === 'falling')
    return add(piece.velocity, cross(piece.spin, sub(world, toWorld(piece.pose, piece.center))))
  const joint = piece.spec.joint
  if (!joint || piece.phase !== 'loose') return v3()
  const axis = rotate(piece.home.q, unit(joint.axis))
  if (joint.kind === 'slide') return scale(axis, piece.rate)
  const pivot = toWorld(piece.home, joint.pivot)
  const at = joint.kind === 'swing' ? toWorld(piece.pose, piece.center) : world
  return cross(scale(axis, piece.rate), sub(at, pivot))
}

export function shove(piece: Piece, world: V3, impulse: V3): void {
  const joint = piece.spec.joint
  if (!joint || piece.phase !== 'loose') return
  const local = toLocal(piece.pose, world)
  piece.rate += effort(piece, joint, local, scale(impulse, HERO_MASS * (joint.load ?? 1))) / piece.inertia
}

function integrate(piece: Piece, joint: JointSpec): number {
  piece.rate += acceleration(piece, joint) * STEP
  piece.angle += piece.rate * STEP
  let hit = 0
  if (piece.angle > joint.max || piece.angle < joint.min) {
    hit = Math.abs(piece.rate)
    piece.angle = clamp(piece.angle, joint.min, joint.max)
    const bounce = joint.bounce ?? 0
    piece.rate = hit > 0.15 ? -piece.rate * bounce : 0
    if (joint.latch && piece.rate === 0) piece.phase = 'settled'
  }
  return hit
}

export function stepPiece(piece: Piece, events: SimEvent[]): void {
  piece.before = piece.pose
  piece.age += STEP
  const joint = piece.spec.joint
  if (piece.phase === 'loose' && joint) {
    const hit = integrate(piece, joint)
    piece.pose = jointPose(piece.home, joint, piece.angle)
    const lever = joint.kind === 'slide' ? 1 : length(armOf(joint, piece.center))
    if (hit * lever > 0.6)
      events.push({ type: 'impact', piece: piece.index, at: toWorld(piece.pose, piece.center), strength: hit * lever })
  } else if (piece.phase === 'falling') {
    const was = toWorld(piece.pose, piece.center)
    const under = was.y < SEA
    piece.velocity = under ? scale(along(piece.velocity, DOWN, STEP * 0.1), 0.93) : along(piece.velocity, DOWN, STEP)
    if (under) piece.spin = scale(piece.spin, 0.95)
    const now = along(was, piece.velocity, STEP)
    const q = normalize(multiply(fromSpin(scale(piece.spin, STEP)), piece.pose.q))
    piece.pose = { q, p: sub(now, rotate(q, piece.center)) }
    if (!under && now.y < SEA)
      events.push({ type: 'splash', at: v3(now.x, SEA, now.z), strength: Math.min(1, piece.reach / 6) })
    if (now.y < SEA - piece.reach - 4) piece.phase = 'gone'
  }
}

export function predict(piece: Piece, seconds: number): Pose {
  const joint = piece.spec.joint
  if (!joint || piece.phase !== 'loose') return piece.pose
  const ghost: Piece = { ...piece }
  for (let t = 0; t < seconds - STEP / 2 && ghost.phase === 'loose'; t += STEP) integrate(ghost, joint)
  return jointPose(piece.home, joint, ghost.angle)
}

export function restPose(piece: Piece): Pose {
  const joint = piece.spec.joint
  if (!joint || piece.phase !== 'loose' || !joint.latch) return piece.pose
  return predict(piece, 8)
}

export const solid = (piece: Piece): boolean => piece.phase !== 'falling' && piece.phase !== 'gone'
