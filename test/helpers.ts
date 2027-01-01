import { createHero, placeHero, stepHero } from '../src/sim/hero.ts'
import type { Hero } from '../src/sim/hero.ts'
import type { V3 } from '../src/sim/math.ts'
import { createPieces, stepPiece } from '../src/sim/pieces.ts'
import { createPlainMover } from '../src/sim/plain.ts'
import type { Controls, Piece, PieceSpec, SimEvent } from '../src/sim/types.ts'
import { IDLE } from '../src/sim/world.ts'

export interface Bench {
  pieces: Piece[]
  hero: Hero
  events: SimEvent[]
  run(seconds: number, c?: Partial<Controls>, until?: () => boolean): void
}

export function bench(specs: PieceSpec[], at: V3, yaw = 0): Bench {
  const pieces = createPieces(specs)
  const hero = createHero(pieces, createPlainMover)
  placeHero(hero, pieces, at, yaw)
  const events: SimEvent[] = []
  return {
    pieces,
    hero,
    events,
    run(seconds, c = {}, until) {
      for (let i = 0; i < Math.round(seconds * 60); i++) {
        for (const p of pieces) stepPiece(p, events)
        stepHero(hero, pieces, { ...IDLE, ...c, jump: !!c.jump && i === 0 }, events)
        if (until?.()) return
      }
    },
  }
}
