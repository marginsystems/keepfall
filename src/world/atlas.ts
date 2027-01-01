import type { Chart, Layer } from './mesh.ts'

export const ATLAS = 2048
const PAD = 2

interface Slot {
  x: number
  y: number
  w: number
  h: number
  turned: boolean
}

function pack(charts: Chart[], k: number): Slot[] | null {
  const sizes = charts.map((c, i) => {
    const w = Math.ceil(Math.max(2, c.w * c.density * k))
    const h = Math.ceil(Math.max(2, c.h * c.density * k))
    return w >= h ? { i, w, h, turned: false } : { i, w: h, h: w, turned: true }
  })
  sizes.sort((a, b) => b.h - a.h || a.i - b.i)
  const slots: Slot[] = []
  const shelves: { y: number; h: number; x: number }[] = []
  let y = 0
  for (const s of sizes) {
    const w = s.w + PAD * 2
    const h = s.h + PAD * 2
    if (w > ATLAS) return null
    let shelf = shelves.find((r) => r.h >= h && r.h <= h * 1.4 + 4 && r.x + w <= ATLAS)
    if (!shelf) {
      shelf = { y, h, x: 0 }
      shelves.push(shelf)
      y += h
      if (y > ATLAS) return null
    }
    slots[s.i] = { x: shelf.x + PAD, y: shelf.y + PAD, w: s.w, h: s.h, turned: s.turned }
    shelf.x += w
  }
  return slots
}

interface Atlas {
  density: number
  map(layer: Layer): Float32Array
}

export function createAtlas(charts: Chart[]): Atlas {
  let lo = 0.5
  let hi = 64
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2
    if (pack(charts, mid)) lo = mid
    else hi = mid
  }
  const slots = pack(charts, lo)
  if (!slots) throw Error('The light atlas is too small')
  return {
    density: lo,
    map(layer) {
      const out = new Float32Array(layer.spot.length)
      layer.chart.forEach((c, i) => {
        const s = slots[c]
        let u = Math.min(1, Math.max(0, layer.spot[i * 2] / charts[c].w))
        let v = Math.min(1, Math.max(0, layer.spot[i * 2 + 1] / charts[c].h))
        if (s.turned) [u, v] = [v, u]
        out[i * 2] = (s.x + 0.5 + u * (s.w - 1)) / ATLAS
        out[i * 2 + 1] = (s.y + 0.5 + v * (s.h - 1)) / ATLAS
      })
      return out
    },
  }
}
