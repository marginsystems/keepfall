import type { Aim, Seek } from './aim.ts'
import { STEP, along, clamp, flat, lerp, mix, smooth, sub, v3 } from './math.ts'
import type { V3 } from './math.ts'

export const PUSH = {
  run: 0.13,
  stand: 0.17,
  least: 0.07,
  most: 0.25,
  surge: 22,
  wait: 0.24,
  over: 0.35,
  near: 0.35,
  lead: 0.1,
  slack: 1.5,
}

export interface Push {
  aim: Aim | null
  seek: Seek
  at: V3
  from: V3
  to: V3
  velocity: V3
  rise: number
  late: number
  clock: number
  length: number
  flight: number
}

const level = (v: V3): V3 => v3(v.x, 0, v.z)

const ticks = (seconds: number): number => Math.round(seconds / STEP) * STEP

const lateness = (speed: number): number => 1 - smooth((speed - 1) / 3)

const share = (late: number): number => lerp(0.5, 1 / 3, late)

const ramp = (u: number, late: number): number => lerp(smooth(u), u * u, late)

export function pushLength(speed: number, room: number, surge = 0): number {
  const wanted = Math.min(PUSH.most, Math.max(lerp(PUSH.stand, PUSH.run, smooth(speed / 4)), surge / PUSH.surge))
  const pace = speed + surge * share(lateness(speed))
  const fits = pace > 0.5 ? (room + PUSH.over) / pace : wanted
  return ticks(clamp(fits, PUSH.least, wanted))
}

export const surgeOf = (from: V3, to: V3): number => flat(sub(to, from))

export const latest = (speed: number): number => Math.max(PUSH.near, speed * PUSH.lead)
export const earliest = (speed: number): number => latest(speed) + speed * PUSH.wait

export function travel(from: V3, to: V3, length: number): V3 {
  return along(v3(), mix(level(from), level(to), share(lateness(flat(from)))), length)
}

export function createPush(seek: Seek, aim: Aim | null, at: V3, from: V3, launch: V3, length: number): Push {
  return {
    aim,
    seek,
    at,
    from: level(from),
    to: level(launch),
    velocity: level(from),
    rise: launch.y,
    late: lateness(flat(from)),
    clock: 0,
    length,
    flight: aim?.arc.time ?? 0,
  }
}

export function advancePush(push: Push): boolean {
  push.clock = Math.min(push.length, push.clock + STEP)
  const next = mix(push.from, push.to, ramp(push.clock / push.length, push.late))
  push.at = along(push.at, mix(push.velocity, next, 0.5), STEP)
  push.velocity = next
  return push.clock > push.length - STEP / 2
}
