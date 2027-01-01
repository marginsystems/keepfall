import { sub, v3 } from './math.ts'
import type { V3 } from './math.ts'
import type { BlockSpec, JointSpec, Look, PieceSpec } from './types.ts'

type Extra = Partial<Omit<BlockSpec, 'min' | 'max'>>
type JointExtra = Partial<Omit<JointSpec, 'pivot'>> & { pivot: V3 }

export function box(
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y0: number,
  y1: number,
  look: Look,
  extra: Extra = {},
): BlockSpec {
  return { min: v3(x0, y0, z0), max: v3(x1, y1, z1), look, ...extra }
}

export function deck(
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  top: number,
  depth: number,
  extra: Extra = {},
): BlockSpec {
  return box(x0, x1, z0, z1, top - depth, top, 'wall', { top: 'paving', ...extra })
}

export function still(id: string, ...blocks: BlockSpec[]): PieceSpec {
  return { id, at: v3(), blocks }
}

export function moving(id: string, blocks: BlockSpec[], joint: JointExtra, shed?: V3): PieceSpec {
  const at = joint.pivot
  return {
    id,
    at,
    shed,
    blocks: blocks.map((b) => ({ ...b, min: sub(b.min, at), max: sub(b.max, at) })),
    joint: {
      kind: 'hinge',
      axis: v3(1, 0, 0),
      min: 0,
      max: 1,
      mass: 2000,
      damping: 0.5,
      ...joint,
      pivot: v3(),
      center: joint.center ? sub(joint.center, at) : undefined,
    },
  }
}

export function loose(id: string, blocks: BlockSpec[], shed: V3): PieceSpec {
  const at = blocks[0].min
  return { id, at, shed, blocks: blocks.map((b) => ({ ...b, min: sub(b.min, at), max: sub(b.max, at) })) }
}
