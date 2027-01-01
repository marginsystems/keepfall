import { add, along, clamp, flat, length, scale, sub, v3 } from './math.ts'
import type { V3 } from './math.ts'

export const FALL = 13
export const LEAP = {
  speed: 7.2,
  most: 7.6,
  rise: 6.4,
  longest: 1.25,
  shortest: 0.42,
  reach: 6.2,
  stretch: 1.3,
  lift: 0.4,
  low: 0.26,
  hurry: 0.6,
}

export interface Arc {
  velocity: V3
  time: number
}

function arcTo(from: V3, to: V3, time: number, g = FALL): V3 {
  const d = sub(to, from)
  return v3(d.x / time, d.y / time + 0.5 * g * time, d.z / time)
}

export function arcAt(from: V3, velocity: V3, t: number, g = FALL): V3 {
  const p = along(from, velocity, t)
  p.y -= 0.5 * g * t * t
  return p
}

function hang(rise: number, run: number, lift = LEAP.lift): number {
  const apex = Math.max(0, rise) + lift + 0.035 * Math.min(run, 8)
  return Math.sqrt((2 * apex) / FALL) + Math.sqrt((2 * Math.max(0.05, apex - rise)) / FALL)
}

function longest(rise: number, run: number): number {
  const byRise = (LEAP.rise + Math.sqrt(Math.max(0, LEAP.rise * LEAP.rise - 2 * FALL * rise))) / FALL
  return Math.min(LEAP.longest, Math.max(hang(rise, run) * LEAP.stretch, LEAP.shortest), byRise)
}

export function planArc(from: V3, to: V3, pace: number, most = LEAP.most): Arc | null {
  const d = sub(to, from)
  const run = flat(d)
  const limit = longest(d.y, run)
  const natural = Math.min(hang(d.y, run), limit)
  const wanted = run / clamp(pace, 4.5, most)
  const time = clamp(
    Math.max(natural, Math.min(wanted, natural * 1.1), run / most),
    LEAP.shortest,
    Math.max(LEAP.shortest, limit),
  )
  const velocity = arcTo(from, to, time)
  if (velocity.y > LEAP.rise + 0.05 || flat(velocity) > most + 0.05) return null
  return { velocity, time }
}

export function flatten(from: V3, to: V3, arc: Arc, most = LEAP.most): Arc {
  const d = sub(to, from)
  const run = flat(d)
  const time = Math.min(
    arc.time,
    Math.max(hang(d.y, run, LEAP.low), run / Math.min(most, flat(arc.velocity) + LEAP.hurry), LEAP.shortest),
  )
  const velocity = arcTo(from, to, time)
  return velocity.y > LEAP.rise ? arc : { velocity, time }
}

export function arcOver(from: V3, to: V3, time: number): Arc {
  return { velocity: arcTo(from, to, time), time }
}

export function steer(at: V3, velocity: V3, to: V3, left: number, most: number): V3 {
  if (left < 0.05) return velocity
  const fix = sub(arcTo(at, to, left), velocity)
  const size = length(fix)
  return add(velocity, size > most ? scale(fix, most / size) : fix)
}

export function grabReach(rise: number, carried = 0): number {
  return Math.min(4.4 - Math.max(0, rise - 1.2) * 0.8, 4.4) + Math.max(0, carried) * 0.7
}

export function leapReach(rise: number, carried = 0): number {
  const most = LEAP.most + Math.max(0, carried)
  return Math.min(LEAP.reach + Math.max(0, carried) * 0.8, most * longest(rise, 5))
}
