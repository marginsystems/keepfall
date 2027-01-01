import type { Object3D } from 'three'
import type { Ground } from '../sim/ground.ts'
import type { Mover } from '../sim/mover.ts'

export interface Actor {
  root: Object3D
  mover: Mover
  show(blend: number, seconds: number): void
}

export interface ActorSource {
  character: Object3D
  ground: Ground
  base: string
}

export type MakeActor = (source: ActorSource) => Promise<Actor>

declare global {
  type LocalActorMaker = MakeActor
}
