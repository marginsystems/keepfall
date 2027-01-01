import assert from 'node:assert/strict'
import test from 'node:test'
import { deck, loose, moving } from '../src/sim/build.ts'
import { distance, toWorld, v3 } from '../src/sim/math.ts'
import { SEA, createPieces, drop, pointVelocity, predict, release, restPose, stepPiece } from '../src/sim/pieces.ts'
import type { Piece, SimEvent } from '../src/sim/types.ts'

const run = (p: Piece, seconds: number, events: SimEvent[] = []): SimEvent[] => {
  for (let i = 0; i < seconds * 60; i++) stepPiece(p, events)
  return events
}

test('a held piece stays put until released', () => {
  const [p] = createPieces([moving('a', [deck(-1, 1, 0, 4, 0, 1)], { pivot: v3(), max: 0.5 })])
  run(p, 1)
  assert.equal(p.angle, 0)
  release(p, [])
  run(p, 1)
  assert.ok(p.angle > 0.1)
})

test('a latched hinge comes to rest at its stop and reports the impact', () => {
  const [p] = createPieces([
    moving('a', [deck(-1, 1, 0, 4, 0, 1)], { pivot: v3(), max: 0.6, latch: true, bounce: 0.2 }),
  ])
  release(p, [])
  const expected = restPose(p)
  const events = run(p, 5)
  assert.equal(p.phase, 'settled')
  assert.equal(p.angle, 0.6)
  assert.ok(events.some((e) => e.type === 'impact'))
  assert.deepEqual(p.pose, expected)
})

test('weight on the free end tilts a sprung hinge further', () => {
  const spec = moving('a', [deck(-1, 1, 0, 4, 0, 1)], {
    pivot: v3(),
    max: 1,
    mass: 300,
    damping: 4,
    spring: { rest: 0, stiffness: 30 },
  })
  const [a, b] = createPieces([spec, spec])
  release(a, [])
  release(b, [])
  b.load = v3(0, 0, 4)
  run(a, 4)
  run(b, 4)
  assert.ok(b.angle > a.angle + 0.02)
})

test('a swing keeps its deck level and its swing going', () => {
  const [p] = createPieces([
    moving('s', [deck(-1, 1, -1, 1, 0, 0.5)], {
      kind: 'swing',
      pivot: v3(0, 8, 0),
      min: -1,
      max: 1,
      start: 0.4,
      damping: 0.05,
      drive: 0.2,
    }),
  ])
  release(p, [])
  const guess = predict(p, 1)
  run(p, 1)
  assert.ok(distance(guess.p, p.pose.p) < 1e-6)
  assert.equal(p.pose.q.w, 1)
  const before = toWorld(p.pose, p.center)
  const v = pointVelocity(p, before)
  stepPiece(p, [])
  const after = toWorld(p.pose, p.center)
  assert.ok(Math.abs((after.z - before.z) * 60 - v.z) < 0.2)
  let most = 0
  for (let i = 0; i < 60 * 20; i++) {
    stepPiece(p, [])
    if (i > 600) most = Math.max(most, Math.abs(p.angle))
  }
  assert.ok(Math.abs(most - 0.4) < 0.05, `swing settled at ${most}`)
})

test('a dropped piece falls, splashes and disappears', () => {
  const [p] = createPieces([loose('d', [deck(-1, 1, 0, 2, SEA + 10, 1)], v3(1, 0, 0))])
  const events: SimEvent[] = []
  drop(p, events)
  run(p, 20, events)
  assert.deepEqual(
    events.map((e) => e.type),
    ['crack', 'splash'],
  )
  assert.equal(p.phase, 'gone')
})
