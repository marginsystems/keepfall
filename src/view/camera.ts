import { Vector3 } from 'three'
import type { PerspectiveCamera } from 'three'
import { add, along, clamp, ease, lerp, smooth, v3, wrap } from '../sim/math.ts'
import type { V3 } from '../sim/math.ts'
import type { Mode } from '../sim/mover.ts'
import { below, clear } from '../sim/shapes.ts'
import type { Shape } from '../sim/shapes.ts'

interface Shot {
  z: number
  yaw: number
  pitch: number
  far: number
  lead: number
  lift?: number
}

const SHOTS: Shot[] = [
  { z: -5, yaw: -0.35, pitch: 0.14, far: 4.6, lead: 1.5 },
  { z: 8, yaw: -0.75, pitch: 0.12, far: 4.6, lead: 1 },
  { z: 17, yaw: -0.4, pitch: 0.16, far: 5, lead: 1.5 },
  { z: 25, yaw: 1.2, pitch: 0.25, far: 7.5, lead: -0.5 },
  { z: 33, yaw: 2.1, pitch: 0.28, far: 8, lead: -1.5 },
  { z: 41, yaw: 1.5, pitch: 0.12, far: 7, lead: 1 },
  { z: 49, yaw: 0.8, pitch: 0.1, far: 5, lead: 1.2 },
  { z: 59, yaw: 0.5, pitch: 0.12, far: 5, lead: 2 },
  { z: 66, yaw: 1.1, pitch: 0.14, far: 5.4, lead: 0.8 },
  { z: 75, yaw: 0.1, pitch: 0.2, far: 5.5, lead: 2 },
  { z: 86, yaw: -0.8, pitch: 0.3, far: 7.5, lead: 2 },
  { z: 97, yaw: 0.1, pitch: 0.24, far: 6.5, lead: 3 },
  { z: 102, yaw: 0.6, pitch: 0.32, far: 8, lead: 4.5, lift: -1 },
  { z: 112, yaw: 1.15, pitch: 0.2, far: 9.5, lead: 3 },
  { z: 123, yaw: 0.95, pitch: 0.1, far: 10, lead: 7, lift: 2.5 },
  { z: 131, yaw: 0.9, pitch: 0.14, far: 10, lead: 6, lift: 1.5 },
  { z: 141, yaw: -0.8, pitch: 0.22, far: 8, lead: 1 },
  { z: 156, yaw: 0.15, pitch: 0.34, far: 8, lead: 5 },
  { z: 168, yaw: 0.8, pitch: 0.24, far: 7.5, lead: 2 },
  { z: 184, yaw: 1.2, pitch: 0.12, far: 6.5, lead: 2 },
  { z: 200, yaw: 0.5, pitch: 0.14, far: 6, lead: 2, lift: 0.8 },
]

function shotAt(z: number, shots: Shot[] = SHOTS): Required<Shot> {
  let i = 0
  while (i < shots.length - 2 && shots[i + 1].z < z) i++
  const a = shots[i]
  const b = shots[i + 1]
  const t = smooth((z - a.z) / (b.z - a.z))
  return {
    z,
    yaw: lerp(a.yaw, b.yaw, t),
    pitch: lerp(a.pitch, b.pitch, t),
    far: lerp(a.far, b.far, t),
    lead: lerp(a.lead, b.lead, t),
    lift: lerp(a.lift ?? 0, b.lift ?? 0, t),
  }
}

export interface Subject {
  at: V3
  velocity: V3
  yaw: number
  mode: Mode
  course: number
  show: boolean
}

export interface Follow {
  yaw: number
  focus: Vector3
  distance: number
  reset(at: V3, yaw: number): void
  turn(dx: number, dy: number): void
  shake(k: number): void
  update(dt: number, s: Subject, shapes: readonly Shape[]): void
}

function track(from: number, to: number, moved: number, rate: number, dt: number): number {
  const h = rate * dt
  if (h <= 0) return from
  const a = -Math.expm1(-h)
  return from + (to - from) * a - moved * (a / h - (1 - a))
}

export function createFollow(camera: PerspectiveCamera): Follow {
  let yaw = 0
  let pitch = 0.2
  let far = 5
  let reach = 5
  let idle = 9
  let jolt = 0
  let clock = 0
  let fresh = true
  let lead = 0
  let lift = 0
  let fov = 55
  const focus = new Vector3()
  const was = new Vector3()
  const want = new Vector3()
  const aim = new Vector3()

  const api: Follow = {
    yaw: 0,
    focus,
    distance: 5,
    reset(at, heading) {
      yaw = heading
      pitch = 0.2
      idle = 9
      jolt = 0
      fresh = true
      focus.set(at.x, at.y + 1.4, at.z)
    },
    turn(dx, dy) {
      if (!dx && !dy) return
      yaw = wrap(yaw - dx * 0.0028)
      pitch = clamp(pitch + dy * 0.0024, -0.35, 1.1)
      idle = 0
    },
    shake(k) {
      jolt = Math.min(1.2, jolt + k)
    },
    update(dt, s, shapes) {
      clock += dt
      idle += dt
      const speed = Math.hypot(s.velocity.x, s.velocity.z)
      const narrow = camera.aspect < 1
      let wantFar = 4.6 + clamp((speed - 3) / 3) * 0.8 + (s.mode === 'air' ? 0.8 : 0) + (narrow ? 1.5 : 0)
      let wantLead = 0.6
      let wantLift = 0
      if (s.show) {
        const shot = shotAt(s.at.z)
        const k = fresh ? 1 : ease(2.4, dt)
        yaw = wrap(yaw + wrap((narrow ? shot.yaw * 0.5 : shot.yaw) - yaw) * k)
        pitch += (shot.pitch - pitch) * k
        wantFar = shot.far + (narrow ? 2 : 0)
        wantLead = shot.lead
        wantLift = shot.lift
      } else if (idle > 1.2) {
        const pull = s.mode === 'hang' || s.mode === 'climb' ? 1.5 : speed > 1.5 ? 0.9 : 0.15
        const goal = s.mode === 'hang' || s.mode === 'climb' ? s.yaw : s.course
        yaw = wrap(yaw + wrap(goal - yaw) * ease(pull, dt))
        pitch += ((s.mode === 'hang' ? 0.12 : 0.2) - pitch) * ease(0.8, dt)
      }
      const k = fresh ? 1 : ease(2, dt)
      far += (wantFar - far) * k
      lead += (wantLead - lead) * k
      lift += (wantLift - lift) * k

      want.set(s.at.x, s.at.y + 1.35, s.at.z)
      if (fresh) {
        focus.copy(want)
        was.copy(want)
        reach = far
      } else {
        focus.x = track(focus.x, want.x, want.x - was.x, 14, dt)
        focus.z = track(focus.z, want.z, want.z - was.z, 14, dt)
        focus.y = track(focus.y, want.y, want.y - was.y, s.mode === 'air' ? 6 : 8, dt)
        was.copy(want)
      }
      const from = v3(focus.x, focus.y, focus.z)
      const back = (p: number): V3 => v3(-Math.sin(yaw) * Math.cos(p), Math.sin(p), -Math.cos(yaw) * Math.cos(p))
      let dir = back(pitch)
      let open = clear(shapes, from, along(from, dir, far)) * far
      if (open < far * 0.7) {
        for (const more of [0.2, 0.4, 0.6]) {
          const d2 = back(Math.min(1.3, pitch + more))
          const o2 = clear(shapes, from, along(from, d2, far)) * far
          if (o2 > open + 0.5) {
            dir = d2
            open = o2
          }
          if (open > far * 0.9) break
        }
      }
      const room = Math.max(0.8, open < far ? open - 0.3 : far)
      reach = fresh || room < reach ? room : reach + (room - reach) * ease(3, dt)
      const eye = along(from, dir, reach)
      const ground = below(shapes, eye.x, eye.z, eye.y + 0.5)
      if (ground && eye.y < ground.y + 0.3) eye.y = ground.y + 0.3
      jolt *= Math.exp(-5 * dt)
      const sx = (Math.sin(clock * 47) + Math.sin(clock * 31 + 1)) * 0.03 * jolt
      const sy = (Math.sin(clock * 53 + 2) + Math.sin(clock * 37)) * 0.03 * jolt
      camera.position.set(eye.x + sx, eye.y + sy, eye.z)
      const ahead = add(from, v3(Math.sin(s.course) * lead, lift, Math.cos(s.course) * lead))
      aim.set(ahead.x, ahead.y + sy * 0.5, ahead.z)
      camera.lookAt(aim)
      const lens = (narrow ? 68 : 55) + clamp((speed - 4) / 4) * 6
      fov = fresh ? lens : fov + (lens - fov) * ease(2.5, dt)
      if (Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov
        camera.updateProjectionMatrix()
      }
      api.yaw = yaw
      api.distance = reach
      fresh = false
    },
  }
  return api
}
