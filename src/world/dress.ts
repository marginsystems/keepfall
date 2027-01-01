import { v3 } from '../sim/math.ts'
import type { V3 } from '../sim/math.ts'
import type { BlockSpec, Look } from '../sim/types.ts'
import { placed, within } from './mesh.ts'
import type { Corner as P, Mesher, Surface } from './mesh.ts'
import { dice } from './noise.ts'
import type { Dice } from './noise.ts'
import { arch, beam, block, lathe, prism, voussoirs } from './solids.ts'

const LOOKS: Record<Look, Surface> = {
  wall: 'wall',
  ashlar: 'ashlar',
  paving: 'paving',
  rubble: 'rubble',
  timber: 'timber',
  iron: 'iron',
  rock: 'rock',
  hidden: 'dark',
}

export function dress(
  m: Mesher,
  b: BlockSpec,
  seed: number,
  floor: number,
  joined: (z: number, y: number) => boolean,
): void {
  if (b.look === 'hidden') return
  const lo: P = [b.min.x, Math.max(b.min.y, floor), b.min.z]
  const hi: P = [b.max.x, b.max.y, b.max.z]
  const roll = dice(seed * 7919 + 13)
  m.shift = [roll(), roll()]
  const side = LOOKS[b.look]
  const top = LOOKS[b.top ?? b.look]
  switch (b.dress) {
    case 'arches':
      return viaduct(m, lo, hi, roll, joined)
    case 'merlons':
      return merlons(m, lo, hi, roll)
    case 'broken':
      return broken(m, side, top, lo, hi, roll)
    case 'corbels':
      return balcony(m, lo, hi)
    case 'deck':
      return platform(m, lo, hi, roll)
    case 'tower':
      return tower(m, lo, hi)
    case 'bay':
      return
    case 'ruin':
      return ruin(m, lo, hi, roll)
    case 'plinth':
      block(m, side, [lo[0], hi[1] - 6, lo[2]], hi, { top, bevel: 0.04, skip: '-y' })
      cornice(m, lo, hi, hi[1] - 0.5)
      return
    default:
      if (hi[1] - lo[1] > 8) return viaduct(m, lo, hi, roll, joined)
      block(m, side, lo, hi, { top, bevel: 0.04, skip: '-y' })
      block(m, 'ashlar', [lo[0], hi[1] - 0.16, lo[2] - 0.04], [hi[0], hi[1] + 0.005, hi[2] + 0.04], { bevel: 0.03 })
  }
}

function cornice(m: Mesher, lo: P, hi: P, y: number, out = 0.18): void {
  block(m, 'ashlar', [lo[0] - out, y, lo[2] - out], [hi[0] + out, y + 0.28, hi[2] + out], { bevel: 0.05 })
  block(m, 'ashlar', [lo[0] - out / 2, y - 0.2, lo[2] - out / 2], [hi[0] + out / 2, y, hi[2] + out / 2], {
    bevel: 0.03,
    skip: '+y',
  })
}

function viaduct(m: Mesher, lo: P, hi: P, roll: Dice, joined: (z: number, y: number) => boolean): void {
  const [x0, y0, z0] = lo
  const [x1, y1, z1] = hi
  const len = z1 - z0
  const bays = Math.max(1, Math.round(len / 9))
  const bay = len / bays
  const pier = Math.min(2.2, bay * 0.26)
  const r = (bay - pier) / 2
  const spring = y1 - 3.2 - r
  const deckBottom = y1 - 2.6
  const before = joined(z0 - 0.05, y1 - 0.2) ? '-z' : ''
  const after = joined(z1 + 0.05, y1 - 0.2) ? '+z' : ''
  block(m, 'wall', [x0, deckBottom, z0], hi, { top: 'paving', bevel: 0.03, skip: before + after })
  const e0 = before ? z0 : z0 - 0.16
  const e1 = after ? z1 : z1 + 0.16
  within(m, [x0 - 0.3, y1 - 1.6, z0 - 0.3], [x1 + 0.3, y1, z1 + 0.3], () => {
    block(m, 'ashlar', [x0 - 0.16, y1 - 0.62, e0], [x1 + 0.16, y1 - 0.36, e1], { bevel: 0.05 })
    for (let z = z0 + 0.5; z < z1 - 0.3; z += 1.1)
      for (const s of [-1, 1]) {
        const x = s < 0 ? x0 : x1
        block(
          m,
          'ashlar',
          [x - (s < 0 ? 0.14 : 0.05), y1 - 1.05, z - 0.14],
          [x + (s > 0 ? 0.14 : 0.05), y1 - 0.62, z + 0.14],
          { bevel: 0.03, skip: '+y' },
        )
      }
  })
  const mid = (x0 + x1) / 2
  const half = (x1 - x0) / 2 - 0.25
  placed(m, v3(mid, 0, 0), -Math.PI / 2, () => {
    for (let i = 0; i <= bays; i++) {
      const c = z0 + i * bay
      const a = Math.max(z0, c - pier / 2 - (i === bays ? pier / 2 : 0))
      const b = Math.min(z1, c + pier / 2 + (i === 0 ? pier / 2 : 0))
      const keep = m.density
      block(m, 'wall', [a, spring - 8, -half], [b, deckBottom, half], { skip: '+y-y' })
      m.density = keep * 0.35
      block(m, 'wall', [a, y0, -half], [b, spring - 8, half], { skip: '+y-y' })
      m.density = keep
      block(m, 'ashlar', [a - 0.12, spring - 0.4, -half - 0.12], [b + 0.12, spring, half + 0.12], { bevel: 0.04 })
    }
    for (let i = 0; i < bays; i++) {
      const c = z0 + (i + 0.5) * bay
      const rr = r - (bays === 1 ? pier / 2 : i === 0 || i === bays - 1 ? pier / 4 : 0)
      const cc = c + (bays === 1 ? 0 : i === 0 ? pier / 4 : i === bays - 1 ? -pier / 4 : 0)
      within(m, [cc - rr, spring, -half], [cc + rr, deckBottom, half], () =>
        arch(m, 'wall', cc, spring, rr, deckBottom, -half, half),
      )
      within(m, [cc - rr - 0.8, spring, -half - 0.2], [cc + rr + 0.8, spring + rr + 0.9, half + 0.2], () => {
        voussoirs(m, 'ashlar', cc, spring, rr - 0.02, 0.6, -half - 0.1, half + 0.1, 13)
      })
    }
  })
  for (const z of [z0 + 0.6, z1 - 0.6]) {
    if (roll() < 0.5) continue
    block(m, 'wall', [x0 - 0.9, y0, z - 0.6], [x0 + 0.3, y1 - 9, z + 0.6], { skip: '-y+x' })
  }
}

function merlons(m: Mesher, lo: P, hi: P, roll: Dice): void {
  const [x0, y0, z0] = lo
  const [x1, y1, z1] = hi
  within(m, [x0 - 0.1, y0 - 1.2, z0], [x1 + 0.1, y1 + 0.8, z1], () => {
    block(m, 'ashlar', [x0, y0 - 1.1, z0], [x1, y1 - 0.3, z1], { bevel: 0.03 })
    for (let z = z0 + 0.1; z < z1 - 0.8; z += 1.9) {
      const end = Math.min(z1, z + 1.15)
      const h = roll() < 0.2 ? roll(0.1, 0.4) : y1 - y0 + 0.45
      block(m, 'ashlar', [x0, y1 - 0.3, z], [x1, y0 + Math.max(0.7, h), end], {
        bevel: 0.04,
        skip: '-y',
        rough: h < 0.5 ? 0.08 : 0,
      })
    }
  })
}

function broken(m: Mesher, side: Surface, top: Surface, lo: P, hi: P, roll: Dice): void {
  const [x0, y0, z0] = lo
  const [x1, y1, z1] = hi
  const slab = Math.min(0.7, (y1 - y0) * 0.4)
  block(m, 'rubble', [x0 + 0.01, y1 - slab, z0 + 0.01], [x1 - 0.01, y1, z1 - 0.01], { top })
  within(
    m,
    [x0 - 0.2, y0 - 1.5, z0 - 0.2],
    [x1 + 0.2, y1, z1 + 0.2],
    () => {
      block(m, side, [x0 + 0.25, y0 + 0.2, z0 + 0.2], [x1 - 0.25, y1 - slab, z1 - 0.2], { skip: '+y', rough: 0.15 })
      const rows = Math.max(1, Math.floor((y1 - slab - y0) / 0.55))
      for (let k = 0; k < rows; k++) {
        const y = y1 - slab - (k + 1) * 0.55
        for (let z = z0 + roll(0, 0.4); z < z1 - 0.5; z += roll(0.7, 1.3)) {
          for (const x of [x0, x1 - 0.6]) {
            if (roll() < 0.25 + k * 0.2) continue
            const inset = k * 0.12 + roll(0, 0.15)
            const sx = x === x0 ? x + inset : x - inset
            block(m, 'ashlar', [sx, y, z], [sx + 0.6, y + 0.53, Math.min(z1, z + roll(0.6, 1.1))], {
              bevel: 0.04,
              rough: 0.06,
            })
          }
        }
        for (let x = x0 + 0.6; x < x1 - 1; x += roll(0.8, 1.4))
          for (const z of [z0 + 0.05, z1 - 0.6]) {
            if (roll() < 0.35 + k * 0.2) continue
            block(m, 'rubble', [x, y, z], [x + 0.75, y + 0.53, z + 0.55], { bevel: 0.04, rough: 0.08 })
          }
      }
      for (let i = 0; i < 6; i++) {
        const x = roll(x0 + 0.8, x1 - 1.6)
        const z = roll(z0 + 0.5, z1 - 1.2)
        block(m, 'rubble', [x, y0 - roll(0.2, 1.2), z], [x + roll(0.6, 1.2), y0 + 0.4, z + roll(0.5, 1)], {
          rough: 0.3,
        })
      }
    },
    0.6,
  )
}

function balcony(m: Mesher, lo: P, hi: P): void {
  const [x0, y0, z0] = lo
  const [x1, y1, z1] = hi
  block(m, 'ashlar', [x0, y1 - 0.4, z0], hi, { top: 'paving', bevel: 0.04 })
  block(m, 'wall', [x0 + 0.08, y0, z0 + 0.06], [x1 - 0.08, y1 - 0.4, z1], { skip: '+y+z' })
  within(m, [x0 - 0.2, y0 - 3.2, z0 - 0.2], [x1 + 0.2, y0, z1], () => {
    for (let x = x0 + 0.5; x < x1; x += 1.25)
      placed(m, v3(x, y0, 0), -Math.PI / 2, () => {
        prism(
          m,
          'ashlar',
          [
            [z1, 0],
            [z0 + 0.6, 0],
            [z0 + 0.6, -0.5],
            [z0 + 1.6, -0.9],
            [z1 - 1.2, -2.6],
            [z1, -3],
          ],
          -0.3,
          0.3,
        )
      })
  })
  within(m, [x0 - 0.2, y0 - 0.2, z0 - 0.2], [x1 + 0.2, y1, z1], () => {
    block(m, 'ashlar', [x0, y0, z0 - 0.02], [x1, y0 + 0.3, z1], { bevel: 0.04, skip: '+z' })
    for (let x = x0 + 0.5; x < x1; x += 1.25)
      block(m, 'ashlar', [x - 0.22, y0 + 0.3, z0 + 0.01], [x + 0.22, y1 - 0.4, z0 + 0.2], { bevel: 0.03 })
  })
}

function platform(m: Mesher, lo: P, hi: P, roll: Dice): void {
  const [x0, y0, z0] = lo
  const [x1, y1, z1] = hi
  within(m, [x0 - 0.3, y0 - 0.4, z0 - 0.3], [x1 + 0.3, y1 + 0.6, z1 + 0.3], () => {
    for (let z = z0; z < z1 - 0.05; z += 0.36) {
      const j = roll(-0.06, 0.06)
      m.shift = [roll(), roll()]
      block(m, 'timber', [x0 + j, y1 - 0.12, z + 0.01], [x1 + j, y1, Math.min(z1, z + 0.35)], { bevel: 0.015 })
    }
    for (const x of [x0 + 0.3, 0, x1 - 0.3])
      block(m, 'timber', [x - 0.16, y0, z0 - 0.2], [x + 0.16, y1 - 0.12, z1 + 0.2], { bevel: 0.02 })
    for (const z of [z0 + 0.3, z1 - 0.3]) {
      block(m, 'timber', [x0 - 0.25, y0 - 0.3, z - 0.18], [x1 + 0.25, y0, z + 0.18], { bevel: 0.02 })
      for (const x of [x0 + 0.1, x1 - 0.1]) {
        block(m, 'timber', [x - 0.12, y0 - 0.3, z - 0.12], [x + 0.12, y1 + 0.5, z + 0.12], { bevel: 0.02 })
        block(m, 'iron', [x - 0.14, y1 + 0.3, z - 0.14], [x + 0.14, y1 + 0.42, z + 0.14])
      }
    }
  })
}

function tower(m: Mesher, lo: P, hi: P): void {
  const [x0, y0, z0] = lo
  const [x1, y1, z1] = hi
  block(m, 'wall', lo, hi, { top: 'paving', bevel: 0.03 })
  within(m, [x0 - 0.5, y0, z0 - 0.5], [x1 + 0.5, y1 + 1.2, z1 + 0.5], () => {
    for (let y = y0 + 4; y < y1 - 2; y += 4.5) {
      block(m, 'ashlar', [x0 - 0.1, y, z0 - 0.1], [x0, y + 0.3, z1 - 0.3], { bevel: 0.03 })
      block(m, 'ashlar', [x1, y, z0 - 0.1], [x1 + 0.1, y + 0.3, z1 - 0.3], { bevel: 0.03 })
      block(m, 'ashlar', [x0, y, z0 - 0.1], [x1, y + 0.3, z0], { bevel: 0.03 })
    }
    for (let y = y0 + 1.5; y < y1 - 2; y += 4.5)
      for (const x of [x0, x1]) {
        const s = x === x0 ? -1 : 1
        const c = (z0 + z1) / 2
        block(m, 'dark', [x - 0.02, y, c - 0.35], [x + 0.02, y + 1.5, c + 0.35])
        const o = x + s * 0.04
        block(m, 'ashlar', [o - 0.1, y - 0.15, c - 0.5], [o + 0.1, y, c + 0.5], { bevel: 0.02 })
        block(m, 'ashlar', [o - 0.1, y + 1.5, c - 0.5], [o + 0.1, y + 1.7, c + 0.5], { bevel: 0.02 })
      }
    for (let y = y0 + 6; y < y1 - 2; y += 4.5) block(m, 'dark', [-0.35, y, z0 - 0.02], [0.35, y + 1.5, z0 + 0.02])
    for (let k = 0; k < 3; k++) {
      const a = x0 + k * 1.6
      block(m, 'ashlar', [a, y1, z0], [a + 0.8, y1 + 0.9, z0 + 0.45], { bevel: 0.04, skip: '-y' })
      const c = z0 + 0.9 + k * 1.1
      if (k < 2) {
        block(m, 'ashlar', [x0, y1, c], [x0 + 0.45, y1 + 0.9, c + 0.7], { bevel: 0.04, skip: '-y' })
        block(m, 'ashlar', [x1 - 0.45, y1, c], [x1, y1 + 0.9, c + 0.7], { bevel: 0.04, skip: '-y' })
      }
    }
    for (let y = y0; y < y1 - 0.5; y += 1)
      for (const x of [x0, x1]) {
        block(
          m,
          'ashlar',
          [x - 0.05 - (x === x1 ? 0.5 : 0), y, z0 - 0.05],
          [x + 0.05 + (x === x0 ? 0.5 : 0), y + 0.48, z0 + 0.5],
        )
      }
  })
}

function ruin(m: Mesher, lo: P, hi: P, roll: Dice): void {
  const c = v3((lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2)
  const r = (hi[0] - lo[0]) / 2
  const h = hi[1] - lo[1]
  lathe(
    m,
    'wall',
    c,
    [
      [r * 1.15, 0],
      [r, 6],
      [r, h - 1.2],
      [r * 1.15, h - 0.6],
      [r * 1.15, h],
      [r * 0.8, h],
      [r * 0.8, h - 1],
      [0, h - 1],
    ],
    18,
  )
  for (let i = 0; i < 9; i++) {
    if (roll() < 0.3) continue
    placed(m, v3(c.x, hi[1], c.z), (i / 9) * Math.PI * 2, () =>
      block(m, 'ashlar', [-0.5, 0, r * 0.85], [0.5, roll(0.6, 1.2), r * 1.15], { bevel: 0.04, skip: '-y', rough: 0.1 }),
    )
  }
  for (let y = 5; y < h - 3; y += 6)
    lathe(
      m,
      'ashlar',
      v3(c.x, c.y + y, c.z),
      [
        [r, 0],
        [r + 0.15, 0.1],
        [r + 0.15, 0.45],
        [r, 0.55],
      ],
      18,
    )
  for (let i = 0; i < 8; i++)
    placed(m, v3(c.x, hi[1] - 4.5 - (i % 2) * 6, c.z), (i / 8) * Math.PI * 2 + 0.4, () => {
      block(m, 'dark', [-0.22, 0, r - 0.1], [0.22, 1.5, r + 0.03])
      block(m, 'ashlar', [-0.4, -0.2, r - 0.1], [0.4, 0, r + 0.15])
      block(m, 'ashlar', [-0.4, 1.5, r - 0.1], [0.4, 1.75, r + 0.12])
    })
  if (roll() < 0.5)
    lathe(
      m,
      'roof',
      v3(c.x, hi[1] - 0.5, c.z),
      [
        [r * 0.85, 0],
        [r * 0.5, 2],
        [0, 5.5],
      ],
      18,
    )
}

export function gantry(m: Mesher, pivot: V3, half: number, reach: number, floor: number): void {
  const { x, y, z } = pivot
  const tip = x - 3.4
  const mast = reach + 0.5
  for (const dz of [-half, half]) {
    const zz = z + dz
    beam(m, 'timber', v3(tip, y + 0.45, zz), v3(mast + 1.5, y + 0.45, zz), 0.5, 0.7)
    beam(m, 'timber', v3(tip + 2, y + 2.2, zz), v3(mast, y + 4.5, zz), 0.4, 0.45)
    beam(m, 'timber', v3(tip, y + 0.6, zz), v3(tip + 2, y + 2.2, zz), 0.4, 0.45)
    for (let t = tip + 2; t < mast - 1; t += 3) {
      const h = (u: number): number => y + 2.2 + ((u - tip - 2) / (mast - tip - 2)) * 2.3
      beam(m, 'timber', v3(t, y + 0.7, zz), v3(t, h(t), zz), 0.25)
      if (t + 3 < mast) beam(m, 'timber', v3(t, y + 0.7, zz), v3(t + 3, h(t + 3), zz), 0.22)
    }
    beam(m, 'timber', v3(mast, floor, zz), v3(mast, y + 5, zz), 0.7)
    beam(m, 'timber', v3(mast - 1.8, floor, zz), v3(mast - 6, y + 0.2, zz), 0.45)
    beam(m, 'timber', v3(mast, y - 5, zz), v3(mast - 3.5, y + 0.2, zz), 0.35)
    block(m, 'rubble', [mast + 0.6, y - 1.6, zz - 0.8], [mast + 2.2, y + 0.1, zz + 0.8], { bevel: 0.08 })
  }
  for (const xx of [x - 2.1, x + 2.1]) {
    beam(m, 'timber', v3(xx, y + 0.3, z - half - 0.7), v3(xx, y + 0.3, z + half + 0.7), 0.45)
    for (const dz of [-half, half])
      lathe(
        m,
        'iron',
        v3(xx, y - 0.15, z + dz),
        [
          [0.12, 0],
          [0.22, 0.12],
          [0.22, 0.3],
        ],
        10,
      )
  }
  beam(m, 'timber', v3(mast, y + 4.5, z - half - 0.5), v3(mast, y + 4.5, z + half + 0.5), 0.45)
  beam(m, 'timber', v3(mast, floor + 1, z - half), v3(mast, y, z + half), 0.3)
  beam(m, 'timber', v3(mast, floor + 1, z + half), v3(mast, y, z - half), 0.3)
}
