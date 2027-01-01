import { box, deck, loose, moving, still } from './build.ts'
import type { Trigger } from './director.ts'
import { v3 } from './math.ts'
import type { V3 } from './math.ts'
import { SEA } from './pieces.ts'
import type { BlockSpec, PieceSpec } from './types.ts'

export interface Checkpoint {
  at: V3
  yaw: number
}
export interface Level {
  pieces: PieceSpec[]
  triggers: Trigger[]
  checkpoints: Checkpoint[]
  goal: string[]
  finish: number
}

const DEEP = SEA - 6
const pier = (x0: number, x1: number, z0: number, z1: number, top: number, extra = {}): BlockSpec =>
  deck(x0, x1, z0, z1, top, top - DEEP, extra)
const wall = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number): BlockSpec =>
  box(x0, x1, z0, z1, y0, y1, 'ashlar', { route: false })
const rail = (x0: number, x1: number, z0: number, z1: number, y: number, h = 0.9): BlockSpec =>
  box(x0, x1, z0, z1, y, y + h, 'ashlar', { route: false, climb: false, dress: 'merlons' })

const bay = (z: number, y: number): BlockSpec[] => [
  box(4, 7.2, z - 2.4, z + 2.4, y - 1, y, 'wall', { top: 'paving', route: false, climb: false, dress: 'bay' }),
  box(5.2, 7.2, z - 2.4, z + 2.4, y, y + 1.2, 'hidden', { route: false, climb: false }),
]

const BACK = v3(-1, 0, 0)
const SIDE = v3(0, 0, 1)

function rampart(): PieceSpec[] {
  const out: PieceSpec[] = [
    loose('gate-rear', [deck(-4, 4, -16, -6, 0, 5, { dress: 'broken' })], v3(-0.5, 0, 0.3)),
    still(
      'rampart',
      pier(-4, 4, -6, 24, 0, { dress: 'arches' }),
      wall(-4, 4, 8, 8.4, 0, 1.0),
      wall(-4, 4, 15, 15.4, 0, 0.55),
      rail(-4.5, -4, -6, 24, 0),
      ...bay(3, 0),
      ...bay(19, 0),
    ),
  ]
  for (let i = 0; i < 5; i++) {
    const z = 24 + i * 3.2
    out.push(
      loose(
        `causeway-${i}`,
        [deck(-2.6, 2.6, z, z + 3.2, 0, 1.6, { dress: 'broken' })],
        v3(0.5 + i * 0.1, 0.1, (i % 2 ? 1 : -1) * 0.4),
      ),
    )
  }
  return out
}

function bastion(): PieceSpec[] {
  return [
    still(
      'bastion',
      pier(-4, 4, 43.5, 53, -0.6, { dress: 'arches' }),
      rail(-4.5, -4, 43.5, 53, -0.6),
      ...bay(48, -0.6),
    ),
    still('terrace', pier(-4, 4, 53, 64, 1.1, { dress: 'arches' }), rail(-4.5, -4, 53, 62, 1.1), ...bay(58, 1.1)),
    moving('balcony', [deck(-3, 3, 67.5, 73, 2.7, 2.4, { grab: true, dress: 'corbels', look: 'ashlar' })], {
      pivot: v3(0, 2.7, 73),
      axis: BACK,
      min: 0,
      max: 0.17,
      mass: 500,
      center: v3(0, 1.5, 72.6),
      damping: 3.5,
      spring: { rest: 0.04, stiffness: 14 },
      load: 0.6,
      kick: 0.2,
      bounce: 0.2,
    }),
    still('gallery', pier(-4, 4, 73, 80, 2.7, { dress: 'arches' }), ...bay(76.5, 2.7)),
  ]
}

function listing(): PieceSpec[] {
  return [
    moving('listing', [deck(-3.5, 3.5, 80, 94, 2.7, 2.5, { dress: 'broken' })], {
      pivot: v3(0, 2.7, 80),
      axis: v3(1, 0, 0.35),
      min: 0,
      max: 0.16,
      mass: 6000,
      center: v3(0, 1.5, 81),
      damping: 2.2,
      spring: { rest: 0.06, stiffness: 12 },
      load: 20,
      kick: 0.05,
      bounce: 0.25,
    }),
    still('quay', pier(-4, 4, 97, 106, -0.4, { dress: 'arches' }), ...bay(101.5, -0.4)),
  ]
}

function crane(): PieceSpec[] {
  return [
    moving('swing', [box(-2.2, 2.2, 110, 115, -1.7, -1.1, 'timber', { dress: 'deck', grab: false })], {
      kind: 'swing',
      pivot: v3(0, 10, 112.5),
      axis: BACK,
      min: -0.6,
      max: 0.6,
      start: -0.36,
      mass: 400,
      damping: 0.02,
      drive: 0.15,
      load: 0.6,
    }),
    still('far-quay', pier(-4, 4, 123, 134, -1.6, { dress: 'arches' }), ...bay(129, -1.6)),
  ]
}

function tower(): PieceSpec[] {
  return [
    still('tower-foot', pier(-2.5, 2.5, 149, 153.5, -5.6, { route: false, climb: false })),
    moving('tower', [box(-2, 2, 149, 153, -5.6, 9.4, 'wall', { dress: 'tower', top: 'paving' })], {
      pivot: v3(0, -5.6, 149),
      axis: BACK,
      min: 0,
      max: Math.PI / 2,
      mass: 40000,
      damping: 0.05,
      kick: 0.36,
      bounce: 0.08,
      latch: true,
      load: 0,
    }),
    still('keep', pier(-4, 4, 149, 164, -1.6, { dress: 'arches' }), ...bay(157, -1.6)),
  ]
}

function fork(): PieceSpec[] {
  return [
    loose('bridge-a', [deck(-2.5, 2.5, 164, 171, -1.6, 1.8, { dress: 'broken' })], v3(0.6, 0, -0.3)),
    loose('bridge-b', [deck(-2.5, 2.5, 171, 178, -1.6, 1.8, { dress: 'broken' })], v3(-0.5, 0.2, 0.4)),
    moving('slab', [deck(2.8, 6.8, 166.5, 175.5, -2.0, 2.2, { dress: 'broken', look: 'ashlar' })], {
      pivot: v3(6.8, -2.0, 171),
      axis: SIDE,
      start: -1.25,
      min: -1.25,
      max: 0,
      mass: 8000,
      damping: 0.1,
      kick: 0.6,
      bounce: 0.1,
      latch: true,
      load: 0,
      center: v3(3.8, -2.6, 171),
    }),
    still('landing', pier(-4, 8, 178, 188, -1.6, { dress: 'arches' })),
    still('shore', pier(-5, 8, 188, 206, -4.2, { dress: 'plinth' })),
  ]
}

const RUINS: [number, number, number, number][] = [
  [-16, 14, 1, 2],
  [-18, 34, 2, 22],
  [-15, 58, 8, 47],
  [-20, 88, 4, 78],
  [-17, 140, 6, 128],
  [-16, 172, 3, 160],
]

const ruin = ([x, z, top]: [number, number, number, number], i: number): PieceSpec =>
  moving(
    `ruin-${i}`,
    [box(x - 2.5, x + 2.5, z - 2.5, z + 2.5, -14, top, 'wall', { route: false, climb: false, dress: 'ruin' })],
    {
      pivot: v3(x - 2.5, -14, z),
      center: v3(x - 4, (top - 14) / 2, z),
      axis: v3(0.3 * (i % 2 ? 1 : -1), 0, 1),
      max: 2.1,
      mass: 30000,
      damping: 0.05,
      kick: 0.22,
      latch: true,
      load: 0,
    },
  )

const TRIGGERS: Trigger[] = [
  ...RUINS.map((r, i): Trigger => ({ id: `ruin-${i}`, cue: { on: 'reach', z: r[3] }, loosen: [`ruin-${i}`] })),
  { id: 'rear', cue: { on: 'reach', z: -100 }, delay: 0.6, drop: ['gate-rear'] },
  ...[0, 1, 2, 3, 4].map((i): Trigger => ({
    id: `causeway-${i}`,
    cue: { on: 'reach', z: 24 + i * 3.2 + 0.4 },
    delay: 0.9,
    drop: [`causeway-${i}`],
  })),
  { id: 'balcony', cue: { on: 'hold', piece: 'balcony' }, delay: 0.35, loosen: ['balcony'] },
  { id: 'listing', cue: { on: 'stand', piece: 'listing' }, delay: 0.3, loosen: ['listing'] },
  { id: 'swing', cue: { on: 'reach', z: 90 }, loosen: ['swing'], opens: true },
  { id: 'tower', cue: { on: 'reach', z: 118 }, loosen: ['tower'], opens: true },
  { id: 'bridge', cue: { on: 'reach', z: 157 }, drop: ['bridge-a'] },
  { id: 'bridge-b', cue: { on: 'after', cue: 'bridge' }, delay: 0.35, drop: ['bridge-b'] },
  { id: 'rescue', cue: { on: 'stranded', z: 150 }, loosen: ['slab'] },
]

export function createLevel(): Level {
  return {
    pieces: [...rampart(), ...bastion(), ...listing(), ...crane(), ...tower(), ...fork(), ...RUINS.map(ruin)],
    triggers: TRIGGERS,
    checkpoints: [
      { at: v3(0, 0, 0), yaw: 0 },
      { at: v3(0, -0.6, 46), yaw: 0 },
      { at: v3(0, 2.7, 76), yaw: 0 },
      { at: v3(0, -0.4, 100), yaw: 0 },
      { at: v3(0, -1.6, 126), yaw: 0 },
      { at: v3(0, -1.6, 153), yaw: 0 },
    ],
    goal: ['shore'],
    finish: 198,
  }
}
