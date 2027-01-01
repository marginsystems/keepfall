import { arrival, catchable, reaim, seek, targetPoint } from './aim.ts'
import type { Aim, Seek, Target } from './aim.ts'
import { carry, createCarrier, dirToCarrier, dirToWorld, lean, squareTo } from './carrier.ts'
import type { Carrier } from './carrier.ts'
import { FALL, LEAP, steer } from './flight.ts'
import { createGround } from './ground.ts'
import type { Ground } from './ground.ts'
import {
  STEP,
  add,
  ahead,
  along,
  clamp,
  distance,
  flat,
  heading,
  origin,
  rotate,
  scale,
  sub,
  toLocal,
  toWorld,
  unit,
  v3,
  yawOf,
} from './math.ts'
import type { V3 } from './math.ts'
import type { Drive, Flight, MakeMover, Mover } from './mover.ts'
import { SEA, pointVelocity, shove, solid } from './pieces.ts'
import { PUSH, advancePush, createPush, earliest, latest, pushLength, surgeOf, travel } from './push.ts'
import type { Push } from './push.ts'
import { WALKABLE, below, shapesIn, slide } from './shapes.ts'
import type { Hit, Shape } from './shapes.ts'
import type { Controls, Piece, SimEvent } from './types.ts'

interface Air {
  at: V3
  velocity: V3
  clock: number
  top: number
  start: number
  left: number
  target: Target | null
  from: number
  carried: V3
}

export interface Hero {
  mover: Mover
  ground: Ground
  carrier: Carrier
  support: number
  block: number
  at: V3
  velocity: V3
  yaw: number
  air: Air | null
  push: Push | null
  coyote: number
  buffered: number
  prefer: number | undefined
  held: boolean
}

const DEADLY = 8

const local = (h: Hero): V3 => v3(h.mover.state.x, h.mover.state.y, h.mover.state.z)

export function createHero(pieces: readonly Piece[], make: MakeMover, ground: Ground = createGround(pieces)): Hero {
  return {
    mover: make(ground),
    ground,
    carrier: createCarrier(),
    support: -1,
    block: -1,
    at: v3(),
    velocity: v3(),
    yaw: 0,
    air: null,
    push: null,
    coyote: 0,
    buffered: 0,
    prefer: undefined,
    held: false,
  }
}

export function placeHero(hero: Hero, pieces: readonly Piece[], at: V3, yaw: number): void {
  hero.carrier = createCarrier()
  hero.air = null
  hero.push = null
  hero.coyote = hero.buffered = 0
  hero.ground.refresh(origin(), at)
  const hit = hero.ground.hit(at.x, at.z, at.y + 0.5)
  const y = hit?.y ?? at.y
  hero.support = hit?.shape.block.piece ?? -1
  hero.block = hit?.shape.block.index ?? -1
  hero.mover.reset({ x: at.x, y, z: at.z, yaw })
  track(hero, pieces)
  hero.velocity = v3()
}

function track(hero: Hero, pieces: readonly Piece[]): void {
  const s = hero.mover.state
  hero.at = hero.air ? hero.air.at : toWorld(hero.carrier.pose, local(hero))
  hero.yaw = s.yaw + yawOf(hero.carrier.pose.q)
  if (hero.air) hero.velocity = hero.air.velocity
  else {
    const base = hero.support >= 0 ? pointVelocity(pieces[hero.support], hero.at) : v3()
    hero.velocity = add(base, dirToWorld(hero.carrier, v3(s.vx, 0, s.vz)))
  }
}

function wish(c: Controls): V3 {
  const n = Math.hypot(c.forward, c.right)
  if (n < 0.2) return v3()
  return scale(ahead(c.heading + Math.atan2(-c.right, c.forward)), Math.min(1, n))
}

function pieceOf(hero: Hero, pieces: readonly Piece[], block: number): number {
  return (
    hero.ground.shape(block)?.block.piece ?? pieces.find((p) => p.blocks.some((b) => b.index === block))?.index ?? -1
  )
}

export function stepHero(hero: Hero, pieces: Piece[], c: Controls, events: SimEvent[]): void {
  for (const p of pieces) p.load = null
  hero.buffered = c.jump ? 0.2 : Math.max(0, hero.buffered - STEP)
  hero.held = false
  if (hero.air) fly(hero, hero.air, pieces, c, events)
  else walk(hero, pieces, c, events)
  track(hero, pieces)
  if (!hero.air && hero.support >= 0) {
    const p = pieces[hero.support]
    const s = hero.mover.state
    p.load = toLocal(p.pose, s.grip ? toWorld(hero.carrier.pose, s.grip) : hero.at)
  }
}

function walk(hero: Hero, pieces: Piece[], c: Controls, events: SimEvent[]): void {
  const s = hero.mover.state
  const climbing = s.mode === 'climb' || s.mode === 'hang'
  if (climbing && s.holds >= 0) {
    hero.support = pieceOf(hero, pieces, s.holds)
    hero.block = s.holds
  }
  const support = hero.support >= 0 ? pieces[hero.support] : null
  if (support && !solid(support)) {
    launch(hero, pieces, add(hero.velocity, v3()), null, false, events, 0, add(hero.velocity, v3()))
    return
  }
  const anchor = climbing && s.grip ? s.grip : local(hero)
  carry(hero.carrier, support, anchor, climbing)
  hero.ground.refresh(hero.carrier.pose, local(hero))

  const turnBy = yawOf(hero.carrier.pose.q)
  const drive: Drive = {
    forward: c.forward,
    right: c.right,
    heading: c.heading - turnBy,
    walk: c.walk,
    jump: false,
    drop: c.drop,
  }
  const w = wish(c)

  if (s.mode === 'hang' && (c.drop || (hero.buffered > 0 && away(hero, w)))) {
    const out = dirToWorld(hero.carrier, ahead(s.yaw + Math.PI))
    const base = pointVelocity(pieces[hero.support], toWorld(hero.carrier.pose, local(hero)))
    hero.buffered = 0
    launch(
      hero,
      pieces,
      add(base, c.drop ? scale(out, 0.8) : add(scale(out, 3.5), v3(0, 4.5, 0))),
      null,
      !c.drop,
      events,
      0,
      base,
    )
    return
  }

  if (hero.push) {
    gather(hero, hero.push, pieces, support, events)
    return
  }

  let asked: Seek | null = null
  if (s.mode === 'ground') {
    const here = toWorld(hero.carrier.pose, local(hero))
    const own = v3(s.vx, 0, s.vz)
    const moving = dirToWorld(hero.carrier, own)
    const dir = flat(w) > 0.3 ? unit(w) : s.speed > 1 ? unit(moving) : dirToWorld(hero.carrier, ahead(s.yaw))
    const edge = edgeAhead(hero, dir)
    const pushing = flat(w) > 0.5
    const manual = hero.buffered > 0
    const brink = pushing && edge < 0.5 + s.speed * 0.22 && deadly(hero, dir, edge)
    const running = s.speed > 3 && pushing
    const last = !running || edge <= latest(s.speed)
    const auto = (running && edge < earliest(s.speed)) || brink
    if (manual || auto) {
      const carried = support ? pointVelocity(support, here) : v3()
      const look: Seek = {
        from: here,
        dir,
        pace: Math.max(s.speed, 5),
        carried,
        support: hero.support,
        only: hero.prefer,
      }
      const length = pushLength(s.speed, edge)
      const soon = edge < Math.max(0.45, s.speed * 0.13) || brink
      let aim = edge < 3.5 || hero.prefer !== undefined ? foresee(hero, pieces, look, own, length) : null
      if (aim && !manual && !soon && !across(hero, pieces, aim, moving, carried)) aim = null
      if (aim) {
        if (manual || last || s.ready || swinging(pieces, aim, support)) {
          gather(hero, prepare(hero, pieces, look, aim, own, edge), pieces, support, events)
          return
        }
        if (brink) {
          drive.forward = drive.right = 0
          hero.held = true
        }
      } else if (manual) {
        drive.jump = true
        asked = look
      } else if (running && (edge < 0.5 || (s.ready && edge < latest(s.speed) + s.speed * 0.12)) && deep(hero, dir)) {
        gather(hero, begin(hero, look, null, add(moving, v3(0, 3.6, 0)), length), pieces, support, events)
        return
      } else if (brink) {
        drive.forward = drive.right = 0
        hero.held = true
      }
    }
  }

  hero.mover.step(drive)

  if (asked && hero.mover.state.mode === 'ground') {
    const here = toWorld(hero.carrier.pose, local(hero))
    const moving = dirToWorld(hero.carrier, v3(s.vx, 0, s.vz))
    const length = pushLength(s.speed, Infinity)
    begin(hero, { ...asked, from: here }, null, add(moving, v3(0, 4.8, 0)), length)
    return
  }
  if (drive.jump) hero.buffered = 0

  if (s.mode === 'ground' || s.mode === 'recover') {
    const hit = footing(hero, s.x, s.y, s.z)
    if (!hit || s.y - hit.y > 0.5 || hit.shape.level < WALKABLE) {
      const here = toWorld(hero.carrier.pose, local(hero))
      const carried = support ? pointVelocity(support, here) : v3()
      launch(hero, pieces, add(carried, dirToWorld(hero.carrier, v3(s.vx, 0, s.vz))), null, false, events, 0, carried)
      hero.coyote = 0.15
      return
    }
    hero.support = hit.shape.block.piece
    hero.block = hit.shape.block.index
  }
}

function swinging(pieces: readonly Piece[], aim: Aim, support: Piece | null): boolean {
  return pieces[aim.target.piece].spec.joint?.kind === 'swing' || support?.spec.joint?.kind === 'swing'
}

function across(hero: Hero, pieces: readonly Piece[], aim: Aim, moving: V3, carried: V3): boolean {
  const own = flat(sub(aim.arc.velocity, carried))
  return own > flat(moving) * 0.85 && targetPoint(aim.target, pieces).y > hero.at.y - 1.5
}

function endOf(hero: Hero, look: Seek, own: V3, to: V3, length: number): Seek {
  const there = along(add(look.from, dirToWorld(hero.carrier, travel(own, to, length))), look.carried, length)
  return { ...look, from: v3(there.x, look.from.y + look.carried.y * length, there.z) }
}

function foresee(hero: Hero, pieces: readonly Piece[], look: Seek, own: V3, length: number): Aim | null {
  const shapes = shapesIn(pieces, undefined, look.from, 16)
  return seek(pieces, shapes, endOf(hero, look, own, own, length)) ?? seek(pieces, shapes, look)
}

function prepare(hero: Hero, pieces: readonly Piece[], look: Seek, aim: Aim, own: V3, edge: number): Push {
  const shapes = shapesIn(pieces, undefined, look.from, 16)
  const launchOf = (a: Aim): V3 => dirToCarrier(hero.carrier, sub(a.arc.velocity, look.carried))
  const span = pushLength(flat(own), edge, surgeOf(own, launchOf(aim)))
  let planned = aim
  for (let i = 0; i < 2; i++) {
    planned = reaim(pieces, shapes, aim, endOf(hero, look, own, launchOf(planned), span)) ?? planned
  }
  return begin(hero, look, planned, sub(planned.arc.velocity, look.carried), span)
}

function begin(hero: Hero, look: Seek, aim: Aim | null, own: V3, length: number): Push {
  const s = hero.mover.state
  hero.buffered = 0
  hero.push = createPush(look, aim, local(hero), v3(s.vx, 0, s.vz), dirToCarrier(hero.carrier, own), length)
  return hero.push
}

function fallTime(hero: Hero, push: Push): number {
  const ahead = along(push.at, push.to, 0.5)
  const drop = clamp(push.at.y - hero.ground.surface(ahead.x, ahead.z, push.at.y + 0.3), 0, 6)
  return (push.rise + Math.sqrt(push.rise ** 2 + 2 * FALL * drop)) / FALL
}

function gather(hero: Hero, push: Push, pieces: Piece[], support: Piece | null, events: SimEvent[]): void {
  const done = advancePush(push)
  if (!push.aim) {
    const free = hero.ground.move(push.at, push.at.y)
    push.at = v3(free.x, push.at.y, free.z)
  }
  const floor = hero.ground.surface(push.at.x, push.at.z, push.at.y + 0.45)
  if (Math.abs(floor - push.at.y) < 0.3) push.at.y = floor
  const grab = push.aim?.target.kind === 'grab'
  hero.mover.windUp({
    at: push.at,
    velocity: push.velocity,
    launch: v3(push.to.x, push.rise, push.to.z),
    clock: push.clock,
    length: push.length,
    flight: push.flight || fallTime(hero, push),
    reach: grab,
  })
  if (!done) return
  const here = toWorld(hero.carrier.pose, local(hero))
  const carried = support ? pointVelocity(support, here) : v3()
  const aim =
    push.aim && solid(pieces[push.aim.target.piece])
      ? reaim(pieces, shapesIn(pieces, undefined, here, 16), push.aim, { ...push.seek, from: here, carried })
      : null
  if (!aim) {
    const own = dirToWorld(hero.carrier, v3(push.to.x, push.rise, push.to.z))
    launch(hero, pieces, add(carried, own), null, true, events, 0, carried)
    return
  }
  if (support) shove(support, here, scale(sub(aim.arc.velocity, carried), -0.5))
  const planned = add(carried, dirToWorld(hero.carrier, push.to))
  const fix = sub(aim.arc.velocity, planned)
  const eased =
    flat(fix) < Math.min(PUSH.slack, aim.arc.time * 3) ? v3(planned.x, aim.arc.velocity.y, planned.z) : aim.arc.velocity
  launch(hero, pieces, eased, aim.target, true, events, aim.arc.time, carried)
}

function away(hero: Hero, w: V3): boolean {
  if (flat(w) < 0.5) return false
  const facing = dirToWorld(hero.carrier, ahead(hero.mover.state.yaw))
  return facing.x * w.x + facing.z * w.z < -0.5
}

function footing(hero: Hero, x: number, y: number, z: number): Hit | null {
  const hit = hero.ground.hit(x, z, y + 0.45)
  if (hit && y - hit.y <= 0.5) return hit
  for (const [dx, dz] of SEAM) {
    const near = hero.ground.hit(x + dx, z + dz, y + 0.45)
    if (near && y - near.y <= 0.3) return near
  }
  return hit
}
const SEAM = [
  [0.2, 0],
  [-0.2, 0],
  [0, 0.2],
  [0, -0.2],
]

function edgeAhead(hero: Hero, dir: V3): number {
  const s = hero.mover.state
  const d = unit(dirToCarrier(hero.carrier, dir))
  let y = s.y
  for (let t = 0.1; t < 4; t += 0.1) {
    const x = s.x + d.x * t
    const z = s.z + d.z * t
    if (hero.ground.wall(x, z, y)) return Infinity
    const h = hero.ground.surface(x, z, y + 0.45)
    if (y - h > 0.6) {
      const beyond = hero.ground.surface(s.x + d.x * (t + 0.5), s.z + d.z * (t + 0.5), y + 0.45)
      if (Math.abs(y - beyond) > 0.4) return t
      t += 0.5
      continue
    }
    y = h
  }
  return Infinity
}

function deep(hero: Hero, dir: V3): boolean {
  const s = hero.mover.state
  const d = unit(dirToCarrier(hero.carrier, dir))
  const fall = s.y - hero.ground.surface(s.x + d.x * 1.5, s.z + d.z * 1.5, s.y + 0.45)
  return fall > 1.3 && fall < DEADLY
}

function deadly(hero: Hero, dir: V3, edge: number): boolean {
  const s = hero.mover.state
  const d = unit(dirToCarrier(hero.carrier, dir))
  const t = edge + 0.6
  return s.y - hero.ground.surface(s.x + d.x * t, s.z + d.z * t, s.y + 0.45) >= DEADLY
}

function sample(hero: Hero, air: Air, pieces: readonly Piece[], shapes: readonly Shape[]): Flight {
  let left = air.left
  if (!air.target) {
    const hit = below(shapes, air.at.x, air.at.z, air.at.y + 0.3)
    const drop = Math.max(0, air.at.y - (hit?.y ?? SEA))
    left = (air.velocity.y + Math.sqrt(air.velocity.y ** 2 + 2 * FALL * drop)) / FALL
  }
  const grab = air.target?.kind === 'grab' ? toLocal(hero.carrier.pose, targetPoint(air.target, pieces)) : null
  return {
    at: toLocal(hero.carrier.pose, air.at),
    velocity: dirToCarrier(hero.carrier, air.velocity),
    yaw: hero.mover.state.yaw,
    left,
    clock: air.clock,
    reach: grab,
  }
}

function launch(
  hero: Hero,
  pieces: Piece[],
  velocity: V3,
  target: Target | null,
  pushed: boolean,
  events: SimEvent[],
  time: number,
  carried: V3,
): void {
  const at = toWorld(hero.carrier.pose, local(hero))
  const air: Air = { at, velocity, clock: 0, top: at.y, start: at.y, left: time, target, from: hero.support, carried }
  hero.air = air
  hero.push = null
  hero.support = -1
  hero.coyote = 0
  hero.mover.takeOff(sample(hero, air, pieces, shapesIn(pieces, undefined, at, 12)), pushed)
  if (pushed) events.push({ type: 'leap', carried: flat(carried) })
}

function fly(hero: Hero, air: Air, pieces: Piece[], c: Controls, events: SimEvent[]): void {
  air.clock += STEP
  hero.coyote = Math.max(0, hero.coyote - STEP)
  if (air.target && !solid(pieces[air.target.piece])) air.target = null
  const w = wish(c)
  if (!air.target && hero.coyote > 0 && hero.buffered > 0) {
    const dir = flat(w) > 0.3 ? unit(w) : ahead(hero.yaw)
    const aim = seek(pieces, shapesIn(pieces, undefined, air.at, 16), {
      from: air.at,
      dir,
      pace: 5,
      carried: air.carried,
      support: air.from,
      only: hero.prefer,
    })
    hero.buffered = 0
    if (aim) {
      air.target = aim.target
      air.velocity = aim.arc.velocity
      air.left = aim.arc.time
    } else air.velocity = v3(air.velocity.x, 4.6, air.velocity.z)
    events.push({ type: 'leap', carried: flat(air.carried) })
  }

  if (air.target) {
    air.velocity = steer(air.at, air.velocity, arrival(air.target, pieces, Math.max(0, air.left)), air.left, 14 * STEP)
    air.left -= STEP
    if (air.left < -0.25) air.target = null
  } else if (flat(w) > 0.2) {
    const own = sub(air.velocity, air.carried)
    const pace = Math.max(2, Math.min(LEAP.speed, flat(own)))
    const fix = v3(w.x * pace - own.x, 0, w.z * pace - own.z)
    const k = Math.min(1, (5 * STEP) / Math.max(1e-6, flat(fix)))
    air.velocity = along(air.velocity, fix, k)
  }

  const before = air.at
  const mid = v3(air.velocity.x, air.velocity.y - (FALL * STEP) / 2, air.velocity.z)
  air.velocity = v3(air.velocity.x, air.velocity.y - FALL * STEP, air.velocity.z)
  let next = along(before, mid, STEP)
  const shapes = shapesIn(pieces, undefined, next, 12)

  const anchor = toLocal(hero.carrier.pose, before)
  if (air.target?.kind === 'grab') {
    hero.carrier.before = hero.carrier.pose
    lean(
      hero.carrier,
      anchor,
      squareTo(hero.carrier.pose.q, pieces[air.target.piece].pose.q),
      clamp(STEP / Math.max(STEP, air.left)),
    )
  } else carry(hero.carrier, null, anchor, false)

  if (air.target?.kind === 'grab') {
    const goal = arrival(air.target, pieces)
    if (air.left <= 0 || distance(goal, next) < 0.25) {
      grab(hero, air.target, pieces, events)
      return
    }
  } else {
    const free = slide(shapes, next, next.y - 0.1)
    const px = free.x - next.x
    const pz = free.z - next.z
    const push = Math.hypot(px, pz)
    if (push > 1e-6) {
      const n = v3(px / push, 0, pz / push)
      const into = Math.min(0, air.velocity.x * n.x + air.velocity.z * n.z)
      air.velocity = along(air.velocity, n, -into)
      next = along(next, n, Math.min(push, 0.15))
      if (!air.target || air.left < 0.1) {
        const t = catchable(pieces, shapes, next, mid)
        if (t && t.piece !== air.from) {
          grab(hero, t, pieces, events)
          return
        }
      }
    } else if (!air.target && air.velocity.y < 1 && air.clock > 0.15) {
      const t = catchable(pieces, shapes, next, air.velocity)
      if (t && t.piece !== air.from) {
        grab(hero, t, pieces, events)
        return
      }
    }
  }
  air.at = next
  air.top = Math.max(air.top, next.y)

  if (air.target?.kind !== 'grab') {
    const hit = below(shapes, next.x, next.z, Math.max(before.y, next.y) + 0.3)
    if (hit && hit.shape.level >= WALKABLE) {
      const ground = pointVelocity(pieces[hit.shape.block.piece], next)
      const closing = air.velocity.y - ground.y
      if (closing <= 0.5 && next.y <= hit.y + 0.01) {
        land(hero, air, pieces, hit.shape, hit.y, ground, flat(w) > 0.3, events)
        return
      }
    }
  }
  hero.ground.refresh(hero.carrier.pose, toLocal(hero.carrier.pose, next))
  hero.mover.fly(sample(hero, air, pieces, shapes))
}

function land(
  hero: Hero,
  air: Air,
  pieces: Piece[],
  shape: Shape,
  y: number,
  ground: V3,
  running: boolean,
  events: SimEvent[],
): void {
  const at = v3(air.at.x, y, air.at.z)
  const rel = sub(air.velocity, ground)
  const piece = pieces[shape.block.piece]
  shove(piece, at, scale(rel, 0.6))
  hero.air = null
  hero.support = piece.index
  hero.block = shape.block.index
  const p = toLocal(hero.carrier.pose, at)
  const v = dirToCarrier(hero.carrier, rel)
  hero.ground.refresh(hero.carrier.pose, p)
  const floor = hero.ground.surface(p.x, p.z, p.y + 0.3)
  const speed = Math.hypot(v.x, v.z)
  const k = speed > 6 ? 6 / speed : 1
  hero.mover.land({
    x: p.x,
    y: floor,
    z: p.z,
    yaw: hero.mover.state.yaw,
    vx: v.x * k,
    vz: v.z * k,
    drop: Math.max(0, (air.target ? air.start : air.top) - y),
    impact: Math.max(0, -rel.y),
    running,
  })
  events.push({ type: 'land', at, strength: Math.max(0, -rel.y) })
}

function grab(hero: Hero, target: Target, pieces: Piece[], events: SimEvent[]): void {
  const piece = pieces[target.piece]
  const hold = targetPoint(target, pieces)
  const air = hero.air
  if (air) shove(piece, hold, scale(sub(air.velocity, pointVelocity(piece, hold)), 0.5))
  const anchor = toLocal(hero.carrier.pose, hold)
  lean(hero.carrier, anchor, squareTo(hero.carrier.pose.q, piece.pose.q), 1)
  hero.air = null
  hero.support = piece.index
  hero.block = target.block.index
  const at = toLocal(hero.carrier.pose, hold)
  hero.ground.refresh(hero.carrier.pose, at)
  const inward = rotate(piece.pose.q, target.inward)
  const d = dirToCarrier(hero.carrier, inward)
  const shape = hero.ground.shape(target.block.index)
  const yaw = Math.round(heading(d.x, d.z) / (Math.PI / 2)) * (Math.PI / 2)
  const depth = shape ? (Math.abs(d.x) > 0.5 ? shape.high.x - shape.low.x : shape.high.z - shape.low.z) : 3
  hero.mover.grab({ block: target.block.index, at, yaw, depth })
  events.push({ type: 'grab', piece: piece.index, at: hold })
}
