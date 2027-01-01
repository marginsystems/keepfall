import type { Ground } from './ground.ts'
import type { V3 } from './math.ts'

export type Mode = 'ground' | 'air' | 'climb' | 'hang' | 'recover'

export interface Stance {
  x: number
  y: number
  z: number
  yaw: number
}

export interface MoverState extends Stance {
  vx: number
  vz: number
  speed: number
  mode: Mode
  action: string
  holds: number
  grip: V3 | null
  ready: boolean
}

export interface Drive {
  forward: number
  right: number
  heading: number
  walk: boolean
  jump: boolean
  drop: boolean
}

export interface Flight {
  at: V3
  velocity: V3
  yaw: number
  left: number
  clock: number
  reach: V3 | null
}

export interface Windup {
  at: V3
  velocity: V3
  launch: V3
  clock: number
  length: number
  flight: number
  reach: boolean
}

export interface Landing extends Stance {
  vx: number
  vz: number
  drop: number
  impact: number
  running: boolean
}

export interface Ledge {
  block: number
  at: V3
  yaw: number
  depth: number
}

export interface Mover {
  readonly name: string
  readonly state: MoverState
  reset(at: Stance): void
  step(drive: Drive): void
  windUp(windup: Windup): void
  takeOff(flight: Flight, pushed: boolean): void
  fly(flight: Flight): void
  land(landing: Landing): void
  grab(ledge: Ledge): void
}

export type MakeMover = (ground: Ground) => Mover

export const HANG = { below: 1.95, out: 0.55 }
