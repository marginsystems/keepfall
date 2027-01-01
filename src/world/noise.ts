import { draw } from '../sim/random.ts'

export type Dice = (low?: number, high?: number) => number

export function dice(seed: number): Dice {
  let s = seed
  return (low = 0, high = 1) => {
    const d = draw(s)
    s = d.seed
    return low + (high - low) * d.value
  }
}

function cell(x: number, y: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function noise(x: number, y: number): number {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const u = x - i
  const v = y - j
  const a = u * u * (3 - 2 * u)
  const b = v * v * (3 - 2 * v)
  const top = cell(i, j) + (cell(i + 1, j) - cell(i, j)) * a
  const low = cell(i, j + 1) + (cell(i + 1, j + 1) - cell(i, j + 1)) * a
  return top + (low - top) * b
}

export function fbm(x: number, y: number, octaves = 4): number {
  let sum = 0
  let amp = 0.5
  let f = 1
  let total = 0
  for (let i = 0; i < octaves; i++) {
    sum += noise(x * f + i * 17.3, y * f - i * 9.1) * amp
    total += amp
    amp *= 0.5
    f *= 2.03
  }
  return sum / total
}
