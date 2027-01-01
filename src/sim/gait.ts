import { STEP, clamp, lerp, smooth } from './math.ts'

const WALKING = 1.4
const JOGGING = 5.41
const TOE_OFF = 0.17

export interface Stride {
  from: number
  off: number
  down: number
  left: boolean
}

const cycle = (phase: number): number => ((phase % 1) + 1) % 1

export const strideOn = (phase: number, speed: number): number =>
  cycle(phase + (speed * STEP) / lerp(WALKING, JOGGING, smooth((speed - 1.6) / 1.8)))

export const canPush = (phase: number, speed: number): boolean => speed < 1.5 || cycle(phase + 0.12) % 0.5 < 0.18

export function planStride(phase: number): Stride {
  const base = Math.floor((phase - TOE_OFF + 0.38) / 0.5) * 0.5
  const off = base + TOE_OFF
  return { from: phase, off, down: base + 0.5, left: cycle(base) < 0.25 }
}

export const pushPhase = (s: Stride, u: number): number => cycle(lerp(s.from, s.off, clamp(u)))

export function flightPhase(s: Stride, u: number): number {
  const t = clamp(u)
  return cycle(lerp(s.off, s.down, t + 0.06 * Math.sin(2 * Math.PI * t)))
}
