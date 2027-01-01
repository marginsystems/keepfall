import type { Pose, V3 } from './math.ts'

export type Look = 'wall' | 'ashlar' | 'paving' | 'rubble' | 'timber' | 'iron' | 'rock' | 'hidden'

export interface BlockSpec {
  min: V3
  max: V3
  look: Look
  top?: Look
  climb?: boolean
  grab?: boolean
  route?: boolean
  dress?: Dressing
}

export type Dressing =
  'parapet' | 'merlons' | 'arches' | 'tower' | 'corbels' | 'deck' | 'plinth' | 'broken' | 'plain' | 'bay' | 'ruin'

export interface Spring {
  rest: number
  stiffness: number
}

export interface JointSpec {
  kind: 'hinge' | 'swing' | 'slide'
  pivot: V3
  axis: V3
  min: number
  max: number
  start?: number
  kick?: number
  mass: number
  center?: V3
  damping: number
  spring?: Spring
  bounce?: number
  drive?: number
  load?: number
  free?: boolean
  latch?: boolean
}

export interface PieceSpec {
  id: string
  at: V3
  yaw?: number
  blocks: BlockSpec[]
  joint?: JointSpec
  shed?: V3
}

export type Phase = 'held' | 'loose' | 'settled' | 'falling' | 'gone'

export interface Block extends BlockSpec {
  index: number
  piece: number
}

export interface Piece {
  index: number
  id: string
  spec: PieceSpec
  blocks: Block[]
  home: Pose
  pose: Pose
  before: Pose
  phase: Phase
  angle: number
  rate: number
  velocity: V3
  spin: V3
  age: number
  load: V3 | null
  center: V3
  inertia: number
  reach: number
}

export interface Controls {
  forward: number
  right: number
  heading: number
  jump: boolean
  drop: boolean
  walk: boolean
}

export type SimEvent =
  | { type: 'crack'; piece: number; at: V3 }
  | { type: 'impact'; piece: number; at: V3; strength: number }
  | { type: 'splash'; at: V3; strength: number }
  | { type: 'leap'; carried: number }
  | { type: 'land'; at: V3; strength: number }
  | { type: 'grab'; piece: number; at: V3 }
  | { type: 'rescue'; piece: number }
  | { type: 'checkpoint'; index: number }
  | { type: 'fell' }
  | { type: 'escaped'; seconds: number }
