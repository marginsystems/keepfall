import { createDirector, direct, survey } from './director.ts'
import type { Director } from './director.ts'
import { createGround } from './ground.ts'
import type { Ground } from './ground.ts'
import { createHero, placeHero, stepHero } from './hero.ts'
import type { Hero } from './hero.ts'
import { createLevel } from './level.ts'
import type { Level } from './level.ts'
import { STEP } from './math.ts'
import type { MakeMover } from './mover.ts'
import { SEA, createPieces, stepPiece } from './pieces.ts'
import type { Controls, Piece, SimEvent } from './types.ts'

export type Outcome = 'running' | 'fallen' | 'escaped'

export interface World {
  tick: number
  seconds: number
  level: Level
  pieces: Piece[]
  hero: Hero
  director: Director
  checkpoint: number
  saved: Map<string, number>
  falls: number
  outcome: Outcome
  since: number
}

export const IDLE: Controls = { forward: 0, right: 0, heading: 0, jump: false, drop: false, walk: false }
const RESPAWN = 1.6
const LOST = 14

interface Stage {
  level: Level
  pieces: Piece[]
  ground: Ground
}

export function createStage(level: Level = createLevel()): Stage {
  const pieces = createPieces(level.pieces)
  return { level, pieces, ground: createGround(pieces) }
}

export function createWorld(make: MakeMover, level?: Level, from = 0): World {
  return startWorld(createStage(level), make, from)
}

export function startWorld({ level, pieces, ground }: Stage, make: MakeMover, from = 0): World {
  const world: World = {
    tick: 0,
    seconds: 0,
    level,
    pieces,
    hero: createHero(pieces, make, ground),
    director: createDirector(pieces, level.triggers, level.goal),
    checkpoint: from,
    saved: new Map(),
    falls: 0,
    outcome: 'running',
    since: 0,
  }
  begin(world)
  return world
}

function begin(world: World): void {
  const spot = world.level.checkpoints[world.checkpoint]
  placeHero(world.hero, world.pieces, spot.at, spot.yaw)
  survey(world.director, world.pieces, world.hero.block)
  world.outcome = 'running'
  world.since = 0
}

export function respawn(world: World): void {
  const fresh = createPieces(world.level.pieces)
  const director = createDirector(fresh, world.level.triggers, world.level.goal)
  const kept = new Set<number>()
  for (const [id, at] of world.saved) {
    director.fired.set(id, at)
    const trigger = world.level.triggers.find((t) => t.id === id)
    for (const name of [...(trigger?.loosen ?? []), ...(trigger?.drop ?? [])]) kept.add(director.index.get(name) ?? -1)
  }
  for (const piece of fresh) if (!kept.has(piece.index)) world.pieces[piece.index] = piece
  director.clock = world.director.clock
  world.director = director
  begin(world)
}

export function restart(world: World, from = 0): void {
  const fresh = createPieces(world.level.pieces)
  world.pieces.splice(0, fresh.length, ...fresh)
  world.director = createDirector(world.pieces, world.level.triggers, world.level.goal)
  world.hero.prefer = undefined
  world.checkpoint = from
  world.saved = new Map()
  world.seconds = 0
  world.falls = 0
  begin(world)
}

export function step(world: World, controls: Controls): SimEvent[] {
  const events: SimEvent[] = []
  const { hero, pieces } = world
  world.tick++
  world.since += STEP
  for (const piece of pieces) stepPiece(piece, events)
  stepHero(hero, pieces, world.outcome === 'running' ? controls : { ...IDLE, heading: controls.heading }, events)

  if (world.outcome === 'fallen') {
    if (world.since > RESPAWN) respawn(world)
    return events
  }
  if (world.outcome === 'escaped') return events

  world.seconds += STEP
  const mode = hero.mover.state.mode
  direct(
    world.director,
    pieces,
    { at: hero.at, support: hero.support, block: hero.block, holding: mode === 'hang' || mode === 'climb' },
    events,
  )

  const next = world.level.checkpoints[world.checkpoint + 1]
  if (next && !hero.air && mode === 'ground' && hero.at.z >= next.at.z - 2) {
    world.checkpoint++
    world.saved = new Map(world.director.fired)
    events.push({ type: 'checkpoint', index: world.checkpoint })
  }
  const floor = world.level.checkpoints[world.checkpoint].at.y
  if (hero.air && (hero.at.y < floor - LOST || hero.at.y < SEA + 2)) {
    world.outcome = 'fallen'
    world.since = 0
    world.falls++
    events.push({ type: 'fell' })
  } else if (!hero.air && world.director.goal.has(hero.block) && hero.at.z >= world.level.finish) {
    world.outcome = 'escaped'
    world.since = 0
    events.push({ type: 'escaped', seconds: world.seconds })
  }
  return events
}
