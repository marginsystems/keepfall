import { Vector3 } from 'three'
import type { Bone, Object3D } from 'three'
import type { Stride } from '../sim/gait.ts'
import { clamp, lerp, smooth } from '../sim/math.ts'
import type { Flight, Windup } from '../sim/mover.ts'
import { bone, reach, tilt } from './rig.ts'

export interface Limb {
  upper: Bone
  lower: Bone
  end: Bone
  side: number
}

interface Kick {
  bones: Bone[]
  restore(): void
  stop(): void
  mix(windup: Windup | null, flight: Flight | null, stride: Stride | null, want: Map<string, number>): number | null
  apply(windup: Windup | null, flight: Flight | null, stride: Stride | null, dt: number): void
}

const ANKLE = 0.15

const progress = (f: Flight): number => clamp(f.clock / Math.max(0.3, f.clock + f.left))

export function createKick(character: Object3D, bones: Map<string, Bone>, legs: Limb[]): Kick {
  const pelvis = bone(bones, 'pelvis')
  const spine = bone(bones, 'spine_01')
  const chest = bone(bones, 'spine_02')
  const head = bone(bones, 'neck_01')
  const rest = pelvis.position.clone()
  const feet = legs.map(() => new Vector3())
  const goal = new Vector3()
  const pole = new Vector3()
  const axis = new Vector3()
  const hip = new Vector3()
  let support = 0
  let both = false
  let running = false
  let pushing = false
  let active = false
  let fade = 0
  let last = 0

  const world = (v: Vector3): Vector3 => (character.parent ? character.parent.localToWorld(v) : v)
  const local = (v: Vector3): Vector3 => (character.parent ? character.parent.worldToLocal(v) : v)
  const spot = (out: Vector3, side: number, across: number, up: number, ahead: number): Vector3 => {
    const fx = Math.sin(character.rotation.y)
    const fz = Math.cos(character.rotation.y)
    const c = character.position
    return out.set(c.x + fz * across * side + fx * ahead, c.y + up, c.z - fx * across * side + fz * ahead)
  }
  const toward = (side: number, across: number, up: number, ahead: number): Vector3 => {
    const fx = Math.sin(character.rotation.y)
    const fz = Math.cos(character.rotation.y)
    pole.set(fz * across * side + fx * ahead, up, -fx * across * side + fz * ahead)
    return character.parent ? pole.transformDirection(character.parent.matrixWorld) : pole.normalize()
  }
  const aheadOf = (v: Vector3): number =>
    (v.x - character.position.x) * Math.sin(character.rotation.y) +
    (v.z - character.position.z) * Math.cos(character.rotation.y)

  function start(w: Windup, stride: Stride | null): void {
    legs.forEach((l, i) => local(l.end.getWorldPosition(feet[i])))
    const go = Math.hypot(w.launch.x, w.launch.z)
    const travel = ((Math.hypot(w.velocity.x, w.velocity.z) + go) / 2) * w.length
    both = !stride && go < 1.5
    running = !!stride
    support = stride ? (stride.left ? 0 : 1) : aheadOf(feet[0]) <= aheadOf(feet[1]) ? 0 : 1
    legs.forEach((l, i) => {
      if (both) feet[i].y = character.position.y + 0.11
      else spot(feet[i], l.side, 0.12, ANKLE, clamp(travel - 0.45, -0.05, 0.4))
    })
  }

  function sink(depth: number, lean: number): void {
    if (depth > 1e-4) {
      pelvis.getWorldPosition(hip)
      local(hip).y -= depth
      world(hip)
      if (pelvis.parent) pelvis.position.copy(pelvis.parent.worldToLocal(hip))
      pelvis.updateMatrixWorld(true)
    }
    axis.copy(toward(1, 1, 0, 0))
    tilt(spine, axis, lean * 0.6)
    tilt(chest, axis, lean * 0.4)
    tilt(head, axis, -lean * 0.6)
  }

  function plant(i: number, lift: number, share: number): void {
    const l = legs[i]
    goal.copy(feet[i])
    goal.y += lift
    reach(l.upper, l.lower, l.end, world(goal), toward(l.side, 0.1, 0, 1), share, 0.6)
  }

  function leg(i: number, up: number, ahead: number, share: number): void {
    const l = legs[i]
    reach(l.upper, l.lower, l.end, world(spot(goal, l.side, 0.13, up, ahead)), toward(l.side, 0.1, 0.3, 1), share, 0.6)
  }

  function wind(w: Windup): void {
    const u = clamp(w.clock / w.length)
    const on = smooth(u / 0.4)
    const drive = smooth((u - 0.25) / 0.75)
    const dip = Math.sin(Math.PI * u ** 0.8)
    sink((running ? 0.03 : 0.14) * dip, (running ? 0.15 : 0.25) * smooth(u / 0.7))
    legs.forEach((_, i) => {
      if (both || i === support) plant(i, 0.06 * drive, on)
      else leg(i, lerp(0.3, 0.5, drive), lerp(-0.35, 0.2, drive), on * (running ? 0.6 : 0.8))
    })
  }

  function fly(u: number, clock: number, share: number): void {
    const off = 1 - smooth(clock / 0.3)
    const down = smooth((u - 0.55) / 0.45)
    sink(0, (running ? 0.15 : 0.25) * (1 - smooth(u / 0.7)) * share)
    const hold = 1 - smooth(clock / 0.12)
    if (both) {
      legs.forEach((_, i) => plant(i, 0.06, hold * share))
      return
    }
    const free = 1 - support
    spot(goal, legs[support].side, 0.13, lerp(lerp(0.5, 0.2, off), 0.35, down), lerp(lerp(-0.3, -0.5, off), -0.4, down))
    goal.lerp(feet[support], hold * 0.7)
    const l = legs[support]
    reach(
      l.upper,
      l.lower,
      l.end,
      world(goal),
      toward(l.side, 0.1, 0.3, 1),
      share * lerp(1, running ? 0.7 : 1, 1 - off),
      0.6,
    )
    leg(
      free,
      lerp(lerp(0.62, 0.5, off), 0.16, down),
      lerp(lerp(0.3, 0.2, off), 0.35, down),
      (running ? lerp(0.6, 0.7, 1 - off) : lerp(0.8, 1, 1 - off)) * share,
    )
  }

  return {
    bones: [spine, chest, head],
    stop() {
      pushing = active = false
    },
    restore() {
      pelvis.position.copy(rest)
    },
    mix(windup, flight, stride, want) {
      if (windup) {
        const u = smooth(windup.clock / windup.length)
        if (stride) {
          want.set('Jog_Fwd_Loop', 1)
          return 0.1
        }
        want.set('Jump_Start', 0.4 + 0.6 * u)
        want.set('Idle_Loop', 0.6 * (1 - u))
        return 0.04 + 0.06 * u
      }
      if (!flight || !active) return null
      const u = progress(flight)
      if (stride) {
        const tuck = 0.45 * Math.sin(Math.PI * u) + (flight.reach ? 0.5 * smooth(u / 0.6) : 0)
        want.set('Jog_Fwd_Loop', 1 - Math.min(1, tuck))
        want.set('Jump_Start', Math.min(1, tuck))
        return 0.1 + 0.3 * u
      }
      want.set('Jump_Start', 1)
      return 0.1 + 0.8 * u
    },
    apply(windup, flight, stride, dt) {
      rest.copy(pelvis.position)
      if (windup) {
        if (!pushing) start(windup, stride)
        pushing = active = true
        fade = 1
        last = 0
        wind(windup)
        return
      }
      pushing = false
      if (!active) return
      if (flight) {
        last = progress(flight)
        fade = flight.reach ? 1 - smooth((last - 0.45) / 0.35) : 1
        fly(last, flight.clock, fade)
        return
      }
      fade = Math.max(0, fade - dt / 0.15)
      if (fade <= 0) active = false
      else fly(last, 1, smooth(fade))
    },
  }
}
