export interface V3 {
  x: number
  y: number
  z: number
}
export interface Quat extends V3 {
  w: number
}
export interface Pose {
  p: V3
  q: Quat
}

export const STEP = 1 / 60
export const GRAVITY = 9.81
const UP: Readonly<V3> = { x: 0, y: 1, z: 0 }

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z })
export const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })
export const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
export const scale = (a: V3, k: number): V3 => ({ x: a.x * k, y: a.y * k, z: a.z * k })
export const along = (a: V3, b: V3, k: number): V3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k })
export const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z
export const cross = (a: V3, b: V3): V3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
})
export const length = (a: V3): number => Math.hypot(a.x, a.y, a.z)
export const flat = (a: V3): number => Math.hypot(a.x, a.z)
export const distance = (a: V3, b: V3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
export const unit = (a: V3): V3 => {
  const l = length(a)
  return l > 1e-9 ? scale(a, 1 / l) : v3()
}
export const mix = (a: V3, b: V3, t: number): V3 => along(a, sub(b, a), t)

export const clamp = (x: number, low = 0, high = 1): number => Math.min(high, Math.max(low, x))
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const smooth = (x: number): number => {
  const t = clamp(x)
  return t * t * (3 - 2 * t)
}
export const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
export const ease = (rate: number, dt = STEP): number => 1 - Math.exp(-rate * dt)
export const heading = (x: number, z: number): number => Math.atan2(x, z)
export const ahead = (yaw: number): V3 => v3(Math.sin(yaw), 0, Math.cos(yaw))

const identity = (): Quat => ({ x: 0, y: 0, z: 0, w: 1 })
export function axisAngle(axis: V3, angle: number): Quat {
  const s = Math.sin(angle / 2)
  return { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(angle / 2) }
}
export const turn = (yaw: number): Quat => axisAngle(UP, yaw)
export function multiply(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  }
}
export const invert = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w })
export function normalize(q: Quat): Quat {
  const l = Math.hypot(q.x, q.y, q.z, q.w) || 1
  return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l }
}
export function rotate(q: Quat, v: V3): V3 {
  const tx = 2 * (q.y * v.z - q.z * v.y)
  const ty = 2 * (q.z * v.x - q.x * v.z)
  const tz = 2 * (q.x * v.y - q.y * v.x)
  return {
    x: v.x + q.w * tx + q.y * tz - q.z * ty,
    y: v.y + q.w * ty + q.z * tx - q.x * tz,
    z: v.z + q.w * tz + q.x * ty - q.y * tx,
  }
}
function slerp(a: Quat, b: Quat, t: number): Quat {
  let d = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w
  const s = d < 0 ? -1 : 1
  d *= s
  let ka = 1 - t
  let kb = t
  if (d < 0.9995) {
    const angle = Math.acos(d)
    const n = Math.sin(angle)
    ka = Math.sin((1 - t) * angle) / n
    kb = Math.sin(t * angle) / n
  }
  kb *= s
  return normalize({ x: a.x * ka + b.x * kb, y: a.y * ka + b.y * kb, z: a.z * ka + b.z * kb, w: a.w * ka + b.w * kb })
}
export function between(a: V3, b: V3): Quat {
  const d = dot(a, b)
  if (d < -0.999999) return axisAngle(unit(cross(a, Math.abs(a.x) < 0.9 ? v3(1, 0, 0) : v3(0, 0, 1))), Math.PI)
  const c = cross(a, b)
  return normalize({ x: c.x, y: c.y, z: c.z, w: 1 + d })
}
export function spinOf(q: Quat): V3 {
  const s = q.w < 0 ? -1 : 1
  const n = Math.hypot(q.x, q.y, q.z)
  if (n < 1e-9) return v3()
  const k = (s * 2 * Math.atan2(n, q.w * s)) / n
  return v3(q.x * k, q.y * k, q.z * k)
}
export function fromSpin(v: V3): Quat {
  const a = length(v)
  return a < 1e-12 ? identity() : axisAngle(scale(v, 1 / a), a)
}
export function yawOf(q: Quat): number {
  const f = rotate(q, v3(0, 0, 1))
  if (Math.hypot(f.x, f.z) > 0.3) return Math.atan2(f.x, f.z)
  const r = rotate(q, v3(1, 0, 0))
  return Math.atan2(-r.z, r.x)
}
export const twist = (q: Quat): Quat => {
  const l = Math.hypot(q.y, q.w)
  return l < 1e-9 ? identity() : { x: 0, y: q.y / l, z: 0, w: q.w / l }
}
export const tiltOf = (q: Quat): number => Math.acos(clamp(rotate(q, UP).y, -1, 1))

export const origin = (): Pose => ({ p: v3(), q: identity() })
export const toWorld = (pose: Pose, v: V3): V3 => add(pose.p, rotate(pose.q, v))
export const toLocal = (pose: Pose, v: V3): V3 => rotate(invert(pose.q), sub(v, pose.p))
export const compose = (outer: Pose, inner: Pose): Pose => ({
  p: toWorld(outer, inner.p),
  q: multiply(outer.q, inner.q),
})
export function inverse(pose: Pose): Pose {
  const q = invert(pose.q)
  return { p: scale(rotate(q, pose.p), -1), q }
}
export const blend = (a: Pose, b: Pose, t: number): Pose => ({ p: mix(a.p, b.p, t), q: slerp(a.q, b.q, t) })
export const pivoted = (q: Quat, local: V3, world: V3): Pose => ({ q, p: sub(world, rotate(q, local)) })
