import assert from 'node:assert/strict'
import test from 'node:test'
import { createLevel } from '../src/sim/level.ts'
import { createPilot, steerPilot } from '../src/sim/pilot.ts'
import { createPlainMover } from '../src/sim/plain.ts'
import type { SimEvent } from '../src/sim/types.ts'
import { IDLE, createWorld, restart, step } from '../src/sim/world.ts'
import type { World } from '../src/sim/world.ts'

function play(world: World, seconds = 100, wait = 0): SimEvent[] {
  const pilot = createPilot()
  const events: SimEvent[] = []
  for (let i = 0; i < seconds * 60 && world.outcome !== 'escaped'; i++)
    events.push(...step(world, i < wait * 60 ? IDLE : steerPilot(pilot, world)))
  return events
}

test('the autopilot escapes and meets every set piece', () => {
  const world = createWorld(createPlainMover)
  const events = play(world)
  assert.equal(world.outcome, 'escaped')
  assert.equal(world.falls, 0)
  assert.ok(world.seconds > 35 && world.seconds < 80, `took ${world.seconds}`)
  const id = (i: number): string => world.pieces[i].id
  assert.ok(events.some((e) => e.type === 'grab' && id(e.piece) === 'balcony'))
  assert.ok(events.some((e) => e.type === 'leap' && e.carried > 2))
  assert.ok(events.some((e) => e.type === 'impact' && id(e.piece) === 'tower'))
  assert.ok(events.some((e) => e.type === 'rescue'))
})

test('every checkpoint leads out, whenever the run starts', () => {
  createLevel().checkpoints.forEach((_, i) => {
    const world = createWorld(createPlainMover, undefined, i)
    play(world, 100, i * 0.7)
    assert.equal(world.outcome, 'escaped', `from checkpoint ${i}`)
  })
})

test('the same inputs give the same run', () => {
  const a = createWorld(createPlainMover)
  const b = createWorld(createPlainMover)
  play(a, 20)
  play(b, 20)
  assert.deepEqual(a.hero.at, b.hero.at)
  restart(a)
  play(a, 20)
  assert.deepEqual(a.hero.at, b.hero.at)
})

test('a fall returns to the last checkpoint with the way restored', () => {
  const world = createWorld(createPlainMover, undefined, 2)
  for (let i = 0; i < 60 * 8 && world.outcome === 'running'; i++)
    step(world, { ...IDLE, forward: 1, heading: -Math.PI / 2, jump: world.hero.held })
  assert.equal(world.outcome, 'fallen')
  for (let i = 0; i < 120; i++) step(world, IDLE)
  assert.equal(world.outcome, 'running')
  assert.equal(world.falls, 1)
  assert.equal(world.pieces[world.hero.support].id, 'gallery')
  play(world)
  assert.equal(world.outcome, 'escaped')
})

test('holding forward alone gets through', () => {
  const world = createWorld(createPlainMover)
  for (let i = 0; i < 100 * 60 && world.outcome !== 'escaped'; i++) step(world, { ...IDLE, forward: 1 })
  assert.equal(world.outcome, 'escaped')
})
