import assert from 'node:assert/strict'
import test from 'node:test'
import { deck, moving, still } from '../src/sim/build.ts'
import { distance, tiltOf, toLocal, toWorld, v3 } from '../src/sim/math.ts'
import type { V3 } from '../src/sim/math.ts'
import { drop, release } from '../src/sim/pieces.ts'
import { bench } from './helpers.ts'

const floor = (id: string, z0: number, z1: number, top = 0) => still(id, deck(-3, 3, z0, z1, top, 6))

test('running at a gap leaps across it', () => {
  const b = bench([floor('a', -5, 8), floor('b', 11, 25)], v3())
  b.run(5, { forward: 1 }, () => b.hero.support === 1)
  assert.equal(b.hero.support, 1)
  assert.ok(b.events.some((e) => e.type === 'leap'))
})

test('a ledge too high to land on is grabbed and climbed', () => {
  const b = bench([floor('a', -5, 8), floor('b', 11, 25, 1.6)], v3())
  b.run(5, { forward: 1 }, () => b.hero.mover.state.mode === 'hang')
  assert.equal(b.hero.mover.state.mode, 'hang')
  b.run(3, { forward: 1 }, () => b.hero.mover.state.mode === 'ground')
  assert.equal(b.hero.support, 1)
  assert.ok(Math.abs(b.hero.at.y - 1.6) < 1e-6)
})

test('hands stay on the edge while the ledge tilts', () => {
  const ledge = moving('l', [deck(-3, 3, 11, 17, 1.6, 2.5, { grab: true })], {
    pivot: v3(0, 1.6, 17),
    axis: v3(-1, 0, 0),
    max: 0.2,
    damping: 3,
  })
  const b = bench([floor('a', -5, 8), ledge], v3())
  b.run(5, { forward: 1 }, () => b.hero.mover.state.mode === 'hang')
  const piece = b.pieces[1]
  const grip = (): V3 => toLocal(piece.pose, toWorld(b.hero.carrier.pose, b.hero.mover.state.grip ?? v3()))
  const body = (): V3 => toLocal(piece.pose, b.hero.at)
  const g0 = grip()
  const b0 = body()
  release(piece, [])
  b.run(2)
  assert.ok(piece.angle > 0.15)
  assert.ok(Math.abs(tiltOf(b.hero.carrier.pose.q) - piece.angle) < 1e-3)
  assert.ok(distance(g0, grip()) < 1e-3)
  assert.ok(distance(b0, body()) < 1e-3)
  b.run(4, { forward: 1 }, () => b.hero.mover.state.mode === 'ground')
  b.run(1.5)
  assert.ok(tiltOf(b.hero.carrier.pose.q) < 0.01, 'stands upright again')
})

test('standing on a moving deck carries the hero along', () => {
  const lift = moving('m', [deck(-2, 2, -2, 2, 0, 0.5)], {
    kind: 'slide',
    pivot: v3(),
    axis: v3(1, 0, 0),
    max: 5,
    kick: 2,
    damping: 0,
  })
  const b = bench([lift], v3())
  release(b.pieces[0], [])
  b.run(1)
  assert.ok(Math.abs(b.hero.at.x - 2) < 0.05)
})

function leapFrom(kick: number): number {
  const cart = moving('c', [deck(-2, 2, -2, 2, 0, 0.5)], {
    kind: 'slide',
    pivot: v3(),
    axis: v3(0, 0, 1),
    max: 50,
    kick,
    damping: 0,
  })
  const b = bench([cart], v3())
  release(b.pieces[0], [])
  b.run(0.2)
  b.run(0.5, { jump: true }, () => !!b.hero.air)
  assert.ok(b.hero.air)
  return b.hero.velocity.z
}

test('jumping off something that moves keeps its speed', () => {
  assert.ok(Math.abs(leapFrom(0)) < 1e-6)
  assert.ok(Math.abs(leapFrom(3) - 3) < 1e-6)
})

test('a gap too wide from rest is crossed with carried speed', () => {
  const attempt = (kick: number): boolean => {
    const cart = moving('c', [deck(-2, 2, -2, 2, 0, 0.5)], {
      kind: 'slide',
      pivot: v3(),
      axis: v3(0, 0, 1),
      max: 50,
      kick,
      damping: 0,
    })
    const b = bench([cart, floor('far', 7.5, 30)], v3(0, 0, 1.5))
    release(b.pieces[0], [])
    b.run(0.5, { forward: 1, jump: true }, () => !!b.hero.air)
    assert.ok(b.hero.air)
    return b.hero.air.target?.piece === 1
  }
  assert.equal(attempt(0), false)
  assert.equal(attempt(3.5), true)
})

test('when the floor gives way the hero falls', () => {
  const b = bench([floor('a', -5, 5)], v3())
  drop(b.pieces[0], [])
  b.run(0.5)
  assert.ok(b.hero.air)
  assert.ok(b.hero.at.y < -1)
})

test('letting go of a ledge drops the hero', () => {
  const b = bench([floor('a', -5, 8), floor('b', 11, 25, 1.6)], v3())
  b.run(5, { forward: 1 }, () => b.hero.mover.state.mode === 'hang')
  b.run(0.1, { drop: true })
  assert.ok(b.hero.air)
})

test('the hero stops at a deadly edge unless told to jump', () => {
  const b = bench([floor('a', -5, 8)], v3())
  b.run(4, { forward: 1 })
  assert.equal(b.hero.support, 0)
  assert.ok(b.hero.held)
  b.run(0.5, { forward: 1, jump: true }, () => !!b.hero.air)
  assert.ok(b.hero.air)
})

test('jumping back off a moving ledge keeps its speed', () => {
  const ledge = moving('l', [deck(-3, 3, 11, 17, 1.6, 6, { grab: true })], {
    kind: 'slide',
    pivot: v3(),
    axis: v3(1, 0, 0),
    max: 50,
    kick: 2,
    damping: 0,
  })
  const b = bench([floor('a', -5, 8), ledge], v3())
  b.run(5, { forward: 1 }, () => b.hero.mover.state.mode === 'hang')
  release(b.pieces[1], [])
  b.run(0.2)
  b.run(0.1, { forward: -1, jump: true })
  const leap = b.events.filter((e) => e.type === 'leap').pop()
  assert.ok(leap?.type === 'leap' && Math.abs(leap.carried - 2) < 1e-6)
})

test('a hard landing with no room to roll is still absorbed', () => {
  const b = bench([floor('a', -5, 1)], v3())
  b.hero.mover.land({ x: 0, y: 0, z: 0, yaw: 0, vx: 0, vz: 4, drop: 3, impact: 9, running: true })
  assert.equal(b.hero.mover.state.action, 'absorb')
})
