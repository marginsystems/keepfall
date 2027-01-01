export type Triple = [number, number, number]

export interface Grid {
  origin: Triple
  spacing: Triple
  counts: Triple
}

export const GRID: Grid = { origin: [-7, -9, -8], spacing: [2, 1.5, 2], counts: [9, 12, 112] }
