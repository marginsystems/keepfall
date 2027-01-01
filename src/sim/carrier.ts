import {
  STEP,
  axisAngle,
  between,
  cross,
  dot,
  ease,
  fromSpin,
  invert,
  length,
  multiply,
  normalize,
  pivoted,
  rotate,
  scale,
  spinOf,
  sub,
  toLocal,
  toWorld,
  twist,
  v3,
} from './math.ts'
import type { Pose, Quat, V3 } from './math.ts'
import type { Piece } from './types.ts'

export interface Carrier {
  pose: Pose
  before: Pose
  velocity: V3
}

export const createCarrier = (): Carrier => ({
  pose: { p: v3(), q: { x: 0, y: 0, z: 0, w: 1 } },
  before: { p: v3(), q: { x: 0, y: 0, z: 0, w: 1 } },
  velocity: v3(),
})

export function carry(carrier: Carrier, piece: Piece | null, anchor: V3, locked: boolean): void {
  carrier.before = carrier.pose
  const was = toWorld(carrier.pose, anchor)
  let now = was
  let q: Quat = carrier.pose.q
  if (piece) {
    now = toWorld(piece.pose, toLocal(piece.before, was))
    const delta = multiply(piece.pose.q, invert(piece.before.q))
    q = normalize(multiply(locked ? delta : twist(delta), q))
  }
  if (!locked) q = upright(q, ease(5))
  carrier.pose = pivoted(q, anchor, now)
  carrier.velocity = scale(sub(now, was), 1 / STEP)
}

function upright(q: Quat, share: number): Quat {
  const level = twist(q)
  const lean = spinOf(multiply(q, invert(level)))
  if (length(lean) < 1e-5) return level
  return normalize(multiply(fromSpin(scale(lean, 1 - share)), level))
}

export function lean(carrier: Carrier, anchor: V3, target: Quat, share: number): void {
  const world = toWorld(carrier.pose, anchor)
  const fix = spinOf(multiply(target, invert(carrier.pose.q)))
  carrier.pose = pivoted(normalize(multiply(fromSpin(scale(fix, share)), carrier.pose.q)), anchor, world)
}

export const dirToWorld = (carrier: Carrier, v: V3): V3 => rotate(carrier.pose.q, v)
export const dirToCarrier = (carrier: Carrier, v: V3): V3 => rotate(invert(carrier.pose.q), v)

export function squareTo(current: Quat, piece: Quat): Quat {
  const axes = [v3(1, 0, 0), v3(0, 1, 0), v3(0, 0, 1)].map((a) => rotate(piece, a))
  let up = axes[0]
  for (const a of axes) if (Math.abs(a.y) > Math.abs(up.y) + 1e-6) up = a
  if (up.y < 0) up = scale(up, -1)
  const side = axes.find((a) => Math.abs(a.x * up.x + a.y * up.y + a.z * up.z) < 0.5) ?? axes[0]
  const forward = rotate(current, v3(0, 0, 1))
  const other = cross(up, side)
  let best = side
  let score = -Infinity
  for (const c of [side, scale(side, -1), other, scale(other, -1)]) {
    const s = c.x * forward.x + c.y * forward.y + c.z * forward.z
    if (s > score) {
      score = s
      best = c
    }
  }
  const lift = between(v3(0, 1, 0), up)
  const f = rotate(lift, v3(0, 0, 1))
  const angle = Math.atan2(dot(cross(f, best), up), dot(f, best))
  return normalize(multiply(axisAngle(up, angle), lift))
}
