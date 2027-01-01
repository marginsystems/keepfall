import { seek } from './aim.ts'
import { STEP, ahead, along, flat, heading, sub, unit, v3 } from './math.ts'
import type { V3 } from './math.ts'
import { pointVelocity } from './pieces.ts'
import type { Link } from './route.ts'
import { faceOf, nearestOnFace, shapeOf, shapesIn } from './shapes.ts'
import type { Face } from './shapes.ts'
import type { Controls, Piece } from './types.ts'
import { IDLE } from './world.ts'
import type { World } from './world.ts'

interface Pilot {
  link: Link | null
  waited: number
  hung: number
  stuck: number
  last: V3
  heading: number
  pause: number
  caught: boolean
  going: boolean
}

export const createPilot = (pause = 0.9): Pilot => ({
  link: null,
  waited: 0,
  hung: 0,
  stuck: 0,
  last: v3(),
  heading: 0,
  pause,
  caught: false,
  going: false,
})

const level = (a: V3, b: V3): V3 => unit(v3(b.x - a.x, 0, b.z - a.z))

function faceNow(world: World, block: number): { face: Face; piece: Piece } {
  const node = world.director.graph.nodes.get(block)
  const piece = node ? world.pieces[node.piece] : world.pieces.find((p) => p.blocks.some((b) => b.index === block))
  const found = piece?.blocks.find((b) => b.index === block)
  if (!piece || !found) throw Error(`No block ${block}`)
  return { face: faceOf(shapeOf(found, piece.pose)), piece }
}

function go(pilot: Pilot, dir: V3, pace = 1, jump = false): Controls {
  if (flat(dir) > 0.1) pilot.heading = heading(dir.x, dir.z)
  return { ...IDLE, heading: pilot.heading, forward: pace, jump }
}

const hold = (pilot: Pilot): Controls => ({ ...IDLE, heading: pilot.heading })

function restless(piece: Piece): boolean {
  return piece.phase !== 'settled' && piece.spec.joint?.latch === true
}

function canLeap(world: World, link: Link, dir: V3, from: V3 = world.hero.at): boolean {
  const { hero, pieces } = world
  const carried = hero.support >= 0 ? pointVelocity(pieces[hero.support], from) : v3()
  const aim = seek(pieces, shapesIn(pieces, undefined, from, 16), {
    from,
    dir,
    pace: Math.max(hero.mover.state.speed, 5),
    carried,
    support: hero.support,
    only: link.to,
  })
  return aim !== null
}

export function steerPilot(pilot: Pilot, world: World): Controls {
  const { hero, director } = world
  const s = hero.mover.state
  pilot.hung = s.mode === 'hang' ? pilot.hung + STEP : 0
  if (world.outcome !== 'running') return hold(pilot)
  if (hero.air) {
    pilot.caught = hero.air.target?.kind === 'grab'
    return pilot.caught ? hold(pilot) : go(pilot, ahead(pilot.heading))
  }
  if (hero.push) return go(pilot, ahead(pilot.heading))
  if (s.mode === 'climb' && hero.mover.state.grip && pilot.caught) return hold(pilot)
  if (s.mode !== 'hang' && s.mode !== 'climb') pilot.caught = false
  if (s.mode === 'climb' || s.mode === 'recover') return go(pilot, ahead(pilot.heading))
  if (s.mode === 'hang' && pilot.hung >= pilot.pause) pilot.caught = false
  if (s.mode === 'hang') return pilot.hung < pilot.pause ? hold(pilot) : go(pilot, ahead(hero.yaw))

  const moved = flat(sub(hero.at, pilot.last)) / STEP
  pilot.last = hero.at
  const route = director.route
  if (!route) {
    hero.prefer = undefined
    return hold(pilot)
  }
  if (!route.length) {
    hero.prefer = undefined
    return go(pilot, level(hero.at, v3(1, 0, world.level.finish + 6)))
  }
  const link = route[0]
  if (link.from !== hero.block) return go(pilot, ahead(pilot.heading))
  pilot.link = link
  const here = faceNow(world, link.from)
  const there = faceNow(world, link.to)

  if (link.kind === 'walk' || link.kind === 'climb' || link.kind === 'drop') {
    hero.prefer = undefined
    if (restless(there.piece))
      return flat(sub(link.start, hero.at)) > 6 ? go(pilot, level(hero.at, link.start), 0.6) : hold(pilot)
    pilot.stuck = moved < 0.4 ? pilot.stuck + STEP : 0
    const target = flat(sub(link.start, hero.at)) > 2.5 && link.kind !== 'walk' ? link.start : link.end
    const onward = along(link.end, level(link.start, link.end), 1.5)
    const aim = target === link.end ? onward : target
    return go(pilot, level(hero.at, aim), 1, pilot.stuck > 0.6 && Math.round(pilot.stuck * 60) % 30 === 0)
  }

  const moving = there.piece.phase === 'loose' || here.piece.phase === 'loose'
  const entry = moving ? nearestOnFace(there.face, here.face.center, 0.6) : link.end
  const exit = moving ? nearestOnFace(here.face, entry, 0.4) : link.start
  const dir = level(exit, entry)
  const left = flat(sub(exit, hero.at))
  const edge = flat(sub(nearestOnFace(here.face, along(hero.at, dir, 30)), hero.at))
  hero.prefer = link.to

  if (restless(there.piece) || restless(here.piece)) {
    hero.prefer = undefined
    return hold(pilot)
  }

  if (moving && (there.piece.spec.joint?.kind === 'swing' || here.piece.spec.joint?.kind === 'swing')) {
    const stage = nearestOnFace(here.face, along(exit, dir, -2.4), 0.6)
    const leaving = here.piece.spec.joint?.kind === 'swing'
    const push = leaving ? pointVelocity(here.piece, hero.at) : v3()
    const helped = !leaving || push.x * dir.x + push.z * dir.z > 2.6 || pilot.waited > 8
    const way = level(hero.at, entry)
    if (helped && edge < 3 && canLeap(world, link, way)) {
      pilot.waited = 0
      pilot.going = false
      return go(pilot, way, 1, true)
    }
    if (!pilot.going && helped) pilot.going = canLeap(world, link, dir, nearestOnFace(here.face, exit, 1.2))
    if (pilot.going) {
      if (edge < 1.3) pilot.going = false
      else return go(pilot, way)
    }
    pilot.waited += STEP
    const toStage = sub(stage, hero.at)
    return !leaving && toStage.x * dir.x + toStage.z * dir.z > 1.2 ? go(pilot, level(hero.at, stage)) : hold(pilot)
  }

  pilot.stuck = moved < 0.4 ? pilot.stuck + STEP : 0
  const approach = along(exit, dir, -2.5)
  if (left > 3.5) return go(pilot, level(hero.at, approach))
  const jump = (edge < 0.9 && s.speed < 3.2) || pilot.stuck > 0.8
  if (jump) pilot.stuck = 0
  return go(pilot, level(hero.at, entry), 1, jump)
}
