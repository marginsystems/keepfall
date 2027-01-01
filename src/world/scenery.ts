import { v3 } from '../sim/math.ts'
import type { V3 } from '../sim/math.ts'
import { SEA } from '../sim/pieces.ts'
import type { PieceSpec } from '../sim/types.ts'
import { gantry } from './dress.ts'
import { CLIFF, coast, crest, height, stack, terrain } from './terrain.ts'
import type { Stack } from './terrain.ts'
import { placed, within } from './mesh.ts'
import type { Mesher } from './mesh.ts'
import { dice } from './noise.ts'
import type { Dice } from './noise.ts'
import { arch, beam, block, lathe, prism, voussoirs } from './solids.ts'

export type Model = 'cliff' | 'face' | 'crag' | 'boulder' | 'fort' | 'barrel' | 'crate' | 'ship' | 'shrub'

export interface Prop {
  model: Model
  part?: string
  at: V3
  yaw: number
  scale: number
  solid?: [number, number, number]
}

export interface Banner {
  at: V3
  yaw: number
  w: number
  h: number
}

export interface Scenery {
  props: Prop[]
  banners: Banner[]
  stacks: Stack[]
}

const FACE_SEA = -Math.PI / 2

const STACKS: Stack[] = [
  { x: -62, z: 40, r: 9, top: -6 },
  { x: -95, z: 150, r: 14, top: 4 },
  { x: -48, z: 250, r: 8, top: -12 },
  { x: -150, z: -40, r: 22, top: 10 },
  { x: -230, z: 330, r: 30, top: 22 },
  { x: -30, z: -70, r: 10, top: -4 },
]

export function scenery(m: Mesher, pieces: PieceSpec[]): Scenery {
  const roll = dice(2027)
  const out: Scenery = { props: [], banners: [], stacks: STACKS }
  terrain(m)
  STACKS.forEach((s, i) => stack(m, s, i * 3.7 + 1))
  cliffs(out, roll)
  citadel(m, out, roll)
  gatehouse(m, out)
  harbour(m, out, roll)
  supports(m, pieces)
  clutter(m, out, roll, pieces)
  return out
}

function cliffs(out: Scenery, roll: Dice): void {
  const k = CLIFF.scale
  const step = CLIFF.length * k * 0.7
  const tall = CLIFF.tall * k
  const lean = (z: number): number => FACE_SEA + 0.6 * Math.atan2(coast(z + 40) - coast(z - 40), 80)
  for (let z = CLIFF.from; z <= CLIFF.to; z += step) {
    out.props.push({ model: 'cliff', at: v3(coast(z) + 3, SEA - 4, z), yaw: lean(z), scale: k })
    const z2 = z + step / 2
    out.props.push({
      model: 'cliff',
      at: v3(coast(z2) + CLIFF.back + 3, crest(z2) - tall + 1, z2),
      yaw: lean(z2),
      scale: k,
    })
  }
  for (let z = -30; z < 230; z += roll(16, 26)) {
    const x = coast(z) + roll(17, 20)
    const size = roll(1.6, 2.6)
    out.props.push({
      model: roll() < 0.5 ? 'face' : 'crag',
      at: v3(x, height(x, z) - size * 1.1, z),
      yaw: FACE_SEA + roll(-0.6, 0.6),
      scale: size,
    })
  }
  for (let z = -30; z < 230; z += roll(12, 22)) {
    const x = coast(z) + roll(19, 26)
    for (let n = 0; n < 3; n++) {
      const px = x + roll(-1.5, 1.5)
      const pz = z + roll(-2.5, 2.5)
      out.props.push({
        model: 'shrub',
        part: `shrub_02_${'abcd'[Math.floor(roll(0, 3.99))]}`,
        at: v3(px, height(px, pz) - 0.25, pz),
        yaw: roll(0, 6.28),
        scale: roll(1.3, 2.2),
      })
    }
  }
  for (const s of STACKS) {
    if (s.x < -120) continue
    for (let n = 0; n < 4; n++) {
      const a = (n / 4) * Math.PI * 2 + roll(-0.3, 0.3)
      out.props.push({
        model: n % 2 ? 'face' : 'crag',
        at: v3(s.x + Math.sin(a) * s.r * 1.15, SEA - 2, s.z + Math.cos(a) * s.r * 0.95),
        yaw: a,
        scale: s.r * 0.4,
      })
    }
  }
}

function footing(m: Mesher, x0: number, x1: number, z0: number, z1: number, top: number): void {
  const keep = m.density
  m.density = 0.15
  block(m, 'wall', [x0, top - 40, z0], [x1, top, z1], { top: 'paving', skip: '-y' })
  m.density = keep
}

function citadel(m: Mesher, out: Scenery, roll: Dice): void {
  const runs: [number, number][] = [
    [-30, 70],
    [150, 200],
  ]
  for (const [a, b] of runs) {
    let x = -Infinity
    for (let z = a; z <= b; z += 5) x = Math.max(x, coast(z) + 21)
    const top = Math.max(crest(a), crest(b), crest((a + b) / 2)) + 1
    footing(m, x - 1, x + 30, a - 2, b + 2, top)
    const count = Math.floor((b - a) / 14.6)
    for (let i = 0; i < count; i++) {
      const part = i % 3 === 1 ? 'wall_thick_straight_02' : 'wall_thick_straight_01'
      out.props.push({ model: 'fort', part, at: v3(x, top, a + i * 14.6), yaw: 0, scale: 1, solid: [4.2, 8, 14.6] })
      if (i % 2 === 0)
        out.banners.push({ at: v3(x - 0.15, top + 6.6, a + i * 14.6 + 7), yaw: FACE_SEA, w: 1.8, h: 4.5 })
    }
    for (const z of [a, a + count * 14.6]) {
      footing(m, x - 6, x + 10, z - 8, z + 8, top - 0.05)
      out.props.push({
        model: 'fort',
        part: 'tower_round',
        at: v3(x + 2, top - 0.05, z),
        yaw: roll(0, 6),
        scale: 1,
        solid: [14, 13, 14],
      })
      spire(m, v3(x + 2, top + 12.5, z), 6.2, 9)
      out.banners.push({ at: v3(x - 5.9, top + 10.5, z), yaw: FACE_SEA, w: 2.2, h: 6 })
    }
    for (let z = a + 12; z < b - 10; z += 22)
      house(m, v3(x + 16 + roll(-2, 4), top, z), roll(8, 11), roll(10, 14), roll(7, 13))
    keepTower(m, v3(x + 24, top, (a + b) / 2), 6, 26)
  }
}

function spire(m: Mesher, at: V3, r: number, h: number): void {
  const keep = m.density
  m.density = 0.15
  lathe(
    m,
    'wall',
    at,
    [
      [r * 0.82, -2],
      [r * 0.82, 2.5],
    ],
    20,
  )
  lathe(
    m,
    'roof',
    at,
    [
      [r, 2.3],
      [r * 0.55, 2.3 + h * 0.35],
      [r * 0.2, 2.3 + h * 0.75],
      [0, 2.3 + h],
    ],
    20,
  )
  lathe(
    m,
    'iron',
    v3(at.x, at.y + 2.3 + h - 0.5, at.z),
    [
      [0.12, 0],
      [0.05, 3],
      [0, 3.2],
    ],
    6,
  )
  m.density = keep
}

function house(m: Mesher, at: V3, w: number, d: number, h: number): void {
  const keep = m.density
  m.density = 0.15
  placed(m, at, 0, () => {
    block(m, 'ashlar', [-w / 2, -1, -d / 2], [w / 2, h, d / 2], { skip: '-y+y' })
    prism(
      m,
      'roof',
      [
        [-w / 2 - 0.5, h - 0.2],
        [w / 2 + 0.5, h - 0.2],
        [0, h + w * 0.4],
      ],
      -d / 2 - 0.4,
      d / 2 + 0.4,
    )
    for (let z = -d / 2 + 2; z < d / 2 - 1; z += 3.2)
      for (let y = 2.5; y < h - 2; y += 4)
        block(m, 'dark', [-w / 2 - 0.05, y, z - 0.5], [-w / 2 + 0.1, y + 1.8, z + 0.5])
  })
  m.density = keep
}

function keepTower(m: Mesher, at: V3, r: number, h: number): void {
  const keep = m.density
  m.density = 0.15
  placed(m, at, 0, () => {
    block(m, 'wall', [-r, -20, -r], [r, h, r], { top: 'paving', skip: '-y' })
    within(m, [-r - 1, 0, -r - 1], [r + 1, h + 2, r + 1], () => {
      block(m, 'ashlar', [-r - 0.5, h - 1.5, -r - 0.5], [r + 0.5, h, r + 0.5])
      for (let t = -r - 0.5; t < r; t += 2.2) {
        block(m, 'ashlar', [t, h, -r - 0.5], [t + 1.2, h + 1.3, -r + 0.2], { skip: '-y' })
        block(m, 'ashlar', [t, h, r - 0.2], [t + 1.2, h + 1.3, r + 0.5], { skip: '-y' })
        block(m, 'ashlar', [-r - 0.5, h, t], [-r + 0.2, h + 1.3, t + 1.2], { skip: '-y' })
        block(m, 'ashlar', [r - 0.2, h, t], [r + 0.5, h + 1.3, t + 1.2], { skip: '-y' })
      }
      for (let y = 6; y < h - 5; y += 7)
        for (const o of [-r / 2, r / 2]) {
          block(m, 'dark', [-r - 0.05, y, o - 0.6], [-r + 0.1, y + 2.6, o + 0.6])
          block(m, 'dark', [o - 0.6, y, -r - 0.05], [o + 0.6, y + 2.6, -r + 0.1])
        }
    })
    for (const [sx, sz] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const c = v3(sx * r, h - 6, sz * r)
      lathe(
        m,
        'wall',
        c,
        [
          [0.3, -3],
          [1.8, 0],
          [1.8, 9],
        ],
        12,
      )
      lathe(
        m,
        'roof',
        c,
        [
          [2.2, 9],
          [0, 14],
        ],
        12,
      )
    }
  })
  m.density = keep
}

function gatehouse(m: Mesher, out: Scenery): void {
  const keep = m.density
  m.density = 0.4
  const z = -22
  block(m, 'wall', [-9, SEA - 4, z - 10], [9, 0, z + 6], { top: 'paving', skip: '-y' })
  block(m, 'wall', [-9, 0, z - 10], [-3, 12, z], { skip: '-y' })
  block(m, 'wall', [3, 0, z - 10], [9, 12, z], { skip: '-y' })
  within(m, [-4, 4, z - 10], [4, 12, z + 0.3], () => {
    arch(m, 'wall', 0, 4.5, 3, 12, z - 10, z)
    voussoirs(m, 'ashlar', 0, 4.5, 3, 0.8, z - 0.2, z + 0.2)
  })
  block(m, 'dark', [-3, 0, z - 9], [3, 8, z - 8.8])
  for (const x of [-10, 10]) {
    lathe(
      m,
      'wall',
      v3(x, SEA - 4, z),
      [
        [5.5, 0],
        [4.6, 30],
        [4.6, 46],
        [5.2, 47],
        [5.2, 49],
      ],
      24,
    )
    spire(m, v3(x, 21, z), 5.4, 9)
    out.banners.push({ at: v3(x, 14, z + 4.75), yaw: 0, w: 2, h: 6 })
  }
  m.density = keep
}

function harbour(m: Mesher, out: Scenery, roll: Dice): void {
  const keep = m.density
  m.density = 0.5
  const y = -4.2
  block(m, 'wall', [-9, SEA - 4, 206], [30, y, 240], { top: 'paving', skip: '-y' })
  block(m, 'wall', [8, SEA - 4, 188], [30, y, 206], { top: 'paving', skip: '-y+z' })
  m.density = keep
  const across = -Math.PI / 2
  out.props.push({ model: 'fort', part: 'wall_thin_gate_01', at: v3(5.2, y, 214), yaw: across, scale: 1 })
  out.props.push({
    model: 'fort',
    part: 'wall_thin_straight_02',
    at: v3(20, y, 214),
    yaw: across,
    scale: 1,
    solid: [14.8, 8, 2.5],
  })
  out.props.push({ model: 'fort', part: 'wall_thin_straight_01', at: v3(-2.2, y, 214), yaw: across, scale: 1 })
  block(m, 'dark', [-2, y, 222], [5, y + 6, 222.2])
  block(m, 'wall', [-17, SEA - 4, 214], [-9, y, 218], { skip: '-y' })
  footing(m, -30, -14, 212, 228, y - 4)
  out.props.push({
    model: 'fort',
    part: 'tower_round',
    at: v3(-22, y - 4, 220),
    yaw: 0.4,
    scale: 1,
    solid: [14, 13, 14],
  })
  spire(m, v3(-22, y + 8.5, 220), 6.2, 9)
  out.banners.push(
    { at: v3(-0.6, y + 7, 213.8), yaw: Math.PI, w: 1.3, h: 3.4 },
    { at: v3(3.6, y + 7, 213.8), yaw: Math.PI, w: 1.3, h: 3.4 },
  )
  keepTower(m, v3(10, y, 262), 9, 34)
  house(m, v3(-6, y, 232), 8, 10, 8)
  for (let i = 0; i < 9; i++) {
    const left = i % 2 === 0
    const at = v3(left ? roll(-8, -6) : roll(9, 12), y, roll(207, 212))
    out.props.push({ model: i % 3 ? 'barrel' : 'crate', at, yaw: roll(0, 6.28), scale: i % 3 ? 1.1 : 1.6 })
  }
  out.props.push({ model: 'ship', at: v3(-58, SEA + 0.6, 205), yaw: 1.2, scale: 1.3 })
  out.props.push({ model: 'ship', at: v3(-120, SEA + 0.6, 80), yaw: 1.9, scale: 1.3 })
  out.props.push({ model: 'ship', at: v3(-170, SEA + 0.6, 250), yaw: 0.6, scale: 1.3 })
}

function supports(m: Mesher, pieces: PieceSpec[]): void {
  const keep = m.density
  m.density = 0.4
  for (const p of pieces) {
    const b = p.blocks[0]
    const x1 = p.at.x + b.max.x
    const x0 = p.at.x + b.min.x
    const z0 = p.at.z + b.min.z
    const z1 = p.at.z + b.max.z
    const y0 = p.at.y + b.min.y
    if (p.joint?.kind === 'swing') {
      const reach = 9
      gantry(m, p.at, (z1 - z0) / 2 - 0.3, reach, y0 - 3)
      block(m, 'wall', [reach - 2, SEA - 4, z0 - 1.5], [reach + 3, y0 - 3, z1 + 1.5], { top: 'paving', skip: '-y' })
      block(m, 'ashlar', [reach - 2.2, y0 - 3.6, z0 - 1.7], [reach + 3.2, y0 - 3.1, z1 + 1.7], { bevel: 0.05 })
      continue
    }
    if (!p.joint && !p.shed) continue
    if (b.dress === 'ruin') {
      const r = (x1 - x0) / 2
      lathe(
        m,
        'wall',
        v3((x0 + x1) / 2, SEA - 4, (z0 + z1) / 2),
        [
          [r * 1.6, 0],
          [r * 1.3, 8],
          [r * 1.15, y0 - SEA + 4],
          [0, y0 - SEA + 4],
        ],
        18,
      )
      continue
    }
    if (p.id === 'gate-rear' || p.id === 'tower' || p.id === 'balcony') continue
    const c = p.id === 'listing' ? z0 + 1.5 : (z0 + z1) / 2
    const w = Math.min(1.1, (z1 - z0) / 4)
    const stump = y0 - (p.id === 'slab' ? 3 : 0.5)
    if (p.id.startsWith('causeway') && Number(p.id.slice(-1)) % 2) continue
    block(m, 'wall', [x0 + 1, SEA - 4, c - w], [x1 - 1, stump - 2.5, c + w], { skip: '-y' })
    block(m, 'rubble', [x0 + 1.2, stump - 2.6, c - w * 0.85], [x1 - 1.3, stump, c + w * 0.8], {
      skip: '-y',
      rough: 0.5,
    })
  }
  m.density = keep
}

function clutter(m: Mesher, out: Scenery, roll: Dice, pieces: PieceSpec[]): void {
  const bays = pieces.flatMap((p) =>
    p.blocks.filter((b) => b.dress === 'bay').map((b) => [b.min.x, b.max.y, (b.min.z + b.max.z) / 2]),
  )
  bays.forEach(([x, y, z], i) => {
    within(m, [x, y - 3, z - 2.6], [x + 3.4, y + 1.2, z + 2.6], () => {
      block(m, 'wall', [x + 0.5, y - 1, z - 2.4], [x + 3.2, y, z + 2.4], { top: 'paving', bevel: 0.03 })
      block(m, 'wall', [x - 0.1, y - 1, z - 2.4], [x + 0.5, y - 0.02, z + 2.4])
      for (const dz of [-1.6, 0, 1.6])
        placed(m, v3(x, y - 1, z + dz), 0, () =>
          prism(
            m,
            'ashlar',
            [
              [0, 0],
              [2.8, 0],
              [0, -2],
            ],
            -0.25,
            0.25,
          ),
        )
      block(m, 'ashlar', [x + 2.9, y, z - 2.4], [x + 3.2, y + 0.8, z + 2.4], { bevel: 0.03, skip: '-y' })
      for (const dz of [-2.4, 2.1])
        block(m, 'ashlar', [x + 0.5, y, z + dz], [x + 2.9, y + 0.8, z + dz + 0.3], { bevel: 0.03, skip: '-y' })
    })
    if (i % 2 === 0) {
      out.props.push({ model: 'crate', at: v3(x + 2.1, y, z - 1), yaw: roll(-0.2, 0.2), scale: 1.7 })
      out.props.push({ model: 'barrel', at: v3(x + 2.2, y, z + 0.5), yaw: roll(0, 6), scale: 1.15 })
      out.props.push({ model: 'barrel', at: v3(x + 2.3, y, z + 1.4), yaw: roll(0, 6), scale: 1 })
    } else {
      out.props.push({ model: 'barrel', at: v3(x + 2.2, y, z - 1.4), yaw: roll(0, 6), scale: 1.1 })
      out.props.push({ model: 'barrel', at: v3(x + 2.3, y, z - 0.5), yaw: roll(0, 6), scale: 1 })
      out.props.push({ model: 'crate', at: v3(x + 2, y, z + 1), yaw: roll(-0.3, 0.3), scale: 1.5 })
      out.props.push({ model: 'crate', at: v3(x + 2, y + 0.69, z + 1), yaw: 0.4, scale: 1.2 })
    }
    beam(m, 'timber', v3(x + 3, y, z + 2.2), v3(x + 3, y + 5.5, z + 2.2), 0.16)
    beam(m, 'timber', v3(x + 3, y + 5.2, z + 2.2), v3(x + 1.5, y + 5.2, z + 2.2), 0.1)
    out.banners.push({ at: v3(x + 2.2, y + 5.15, z + 2.2), yaw: Math.PI, w: 1.1, h: 2.8 })
  })
  for (let z = -10; z < 200; z += roll(18, 30)) {
    const x = roll(-14, -8)
    for (let n = 0; n < 3; n++)
      out.props.push({
        model: 'boulder',
        at: v3(x + roll(-3, 3), SEA - 1.2, z + roll(-4, 4)),
        yaw: roll(0, 6.28),
        scale: roll(4, 10),
      })
  }
}
