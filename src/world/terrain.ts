import { clamp, lerp, smooth, v3 } from '../sim/math.ts'
import { SEA } from '../sim/pieces.ts'
import type { Mesher } from './mesh.ts'
import { fbm, noise } from './noise.ts'

const SHORE = { from: -160, to: 380 }
export const CLIFF = { scale: 2.9, length: 40, tall: 8, back: 7, from: -80, to: 260 }

export function coast(z: number): number {
  const bend = smooth((z - 225) / 70) * -80 + smooth((-z - 40) / 70) * -50
  const bay = 8 * Math.exp(-(((z - 118) / 40) ** 2))
  return 25 + bend + bay + Math.sin(z * 0.025) * 2
}

export function crest(z: number): number {
  const low = smooth((z - 185) / 40) * 12
  return 8 - low * 0.5 + (fbm(z * 0.02, 8.7) - 0.5) * 4 + smooth((-z - 90) / 50) * 14
}

export function height(x: number, z: number): number {
  const d = x - coast(z)
  const top = crest(z)
  const clad = smooth((z - CLIFF.from + 30) / 30) * (1 - smooth((z - CLIFF.to) / 30))
  const jag = (fbm(z * 0.09, x * 0.05) - 0.5) * 6
  const open = smooth((d + jag + 6) / 16)
  const hidden = smooth((d - 5) / 8) * 0.45 + smooth((d - 13) / 5) * 0.55
  const rise = lerp(open, hidden, clad)
  const rough = (fbm(x * 0.07, z * 0.07) - 0.5) * 7 * Math.sin(Math.PI * clamp(rise)) * (1 - clad * 0.7)
  const inland = Math.max(0, d - 45) * 0.3 + (fbm(x * 0.012, z * 0.012) - 0.35) * 40 * smooth((d - 40) / 70)
  const bumps = (fbm(x * 0.1, z * 0.1) - 0.5) * 1.5
  return lerp(SEA - 8, top, rise) + rough + (inland + bumps) * rise
}

export function terrain(m: Mesher): void {
  const keep = m.density
  m.density = 0.1
  const span = 60
  const cols = 56
  const rows = 30
  for (let z0 = SHORE.from; z0 < SHORE.to; z0 += span)
    m.grid(
      'rock',
      rows,
      cols,
      (j, i) => {
        const z = z0 + (j / rows) * span
        const t = i / cols
        const x = coast(z) - 12 + t * t * 170 + t * 40
        return v3(x, height(x, z), z)
      },
      (j, i) => [z0 + (j / rows) * span, (i / cols) * 80],
      [span, 80],
    )
  m.density = keep
}

export interface Stack {
  x: number
  z: number
  r: number
  top: number
}

export function stack(m: Mesher, s: Stack, seed: number): void {
  const keep = m.density
  m.density = 0.08
  const cols = 40
  const rows = 32
  const tall = s.top - SEA + 6
  m.grid(
    'rock',
    cols,
    rows,
    (i, j) => {
      const a = (i / cols) * Math.PI * 2
      const t = j / rows
      const cx = Math.cos(a)
      const cz = Math.sin(a)
      const n = fbm(cx * 1.1 + seed, cz * 1.1 + t * 1.6) - 0.5
      const ridge = 1 - Math.abs(noise(cx * 3 + seed, cz * 3 + t * 2.5) * 2 - 1)
      const fine = fbm(cx * 5 + seed, cz * 5 + t * 12) - 0.5
      const ledge = Math.floor(noise(t * 5 + seed, cx + 3) * 4) * 0.05
      const cap = t > 0.86 ? Math.sqrt(clamp(1 - ((t - 0.86) / 0.14) ** 2)) : 1
      const r = s.r * (1.5 - 0.8 * Math.sqrt(t) + n * 1.1 + ridge * 0.3 + fine * 0.2 + ledge) * cap
      const lean = t * t * s.r * 0.35
      const slant = (cx * 0.5 + n) * s.r * 0.6 * t
      return v3(
        s.x + Math.sin(a) * r * 0.8 + lean * Math.sin(seed),
        SEA - 6 + t * tall + slant,
        s.z + Math.cos(a) * r * 1.2,
      )
    },
    (i, j) => [(i / cols) * s.r * 6.28, (j / rows) * tall],
    [s.r * 6.28, tall],
  )
  m.density = keep
}
