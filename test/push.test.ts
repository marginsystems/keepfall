import assert from 'node:assert/strict'
import test from 'node:test'
import { deck, moving, still } from '../src/sim/build.ts'
import { flat, v3 } from '../src/sim/math.ts'
import { PUSH, advancePush, createPush, earliest, latest, pushLength } from '../src/sim/push.ts'
import { drop, release } from '../src/sim/pieces.ts'
import { bench } from './helpers.ts'

const floor = (id: string, z0: number, z1: number, top = 0) => still(id, deck(-3, 3, z0, z1, top, 6))

test('a wind-up builds speed gradually and ends at launch speed', () => {
  const look = { from: v3(), dir: v3(0, 0, 1), pace: 5, carried: v3(), support: 0 }
  const push = createPush(look, null, v3(), v3(0, 0, 5), v3(0, 4, 7), pushLength(5, 2))
  let last = 5
  let done = false
  while (!done) {
    done = advancePush(push)
    const step = push.velocity.z - last
    assert.ok(step >= -1e-9 && step < 0.5, `speed changed by ${step} in one tick`)
    last = push.velocity.z
  }
  assert.ok(Math.abs(last - 7) < 1e-9)
  assert.ok(Math.abs(push.at.z - 6 * push.length) < 1e-6)
})

test('a wind-up gets shorter close to an edge', () => {
  assert.ok(pushLength(5, 0.1) < pushLength(5, 3))
  assert.ok(pushLength(5, 0) >= PUSH.least - 0.01)
  assert.ok(pushLength(0, 3) > pushLength(5, 3))
  assert.ok(earliest(5) > latest(5))
})

test('the hero pushes off the ground before he flies', () => {
  const b = bench([floor('a', -5, 8), floor('b', 12, 25)], v3())
  b.run(5, { forward: 1 }, () => !!b.hero.push)
  assert.ok(b.hero.push)
  assert.equal(b.hero.air, null)
  assert.equal(b.hero.support, 0)
  assert.ok(!b.events.some((e) => e.type === 'leap'))
  let last = flat(b.hero.velocity)
  let worst = 0
  let ticks = 0
  while (!b.hero.air && ticks++ < 30) {
    assert.equal(b.hero.at.y, 0)
    b.run(1 / 60, { forward: 1 })
    worst = Math.max(worst, Math.abs(flat(b.hero.velocity) - last))
    last = flat(b.hero.velocity)
  }
  assert.ok(b.hero.air)
  assert.ok(ticks > 3)
  assert.ok(worst < 0.8, `speed changed by ${worst} in one tick`)
  b.run(3, { forward: 1 }, () => b.hero.support === 1)
  assert.equal(b.hero.support, 1)
})

test('a running leap waits for a foot that can push', () => {
  let ready = 0
  for (let i = 0; i < 8; i++) {
    const b = bench([floor('a', -8, 8), floor('b', 10.5, 25)], v3(0, 0, -i * 0.34))
    let before = false
    b.run(5, { forward: 1 }, () => {
      if (b.hero.push) return true
      before = b.hero.mover.state.ready
      return false
    })
    assert.ok(b.hero.push)
    if (before) ready++
  }
  assert.ok(ready >= 5, `${ready} of 8`)
})

test('a jump pressed once still happens after the wind-up', () => {
  const b = bench([floor('a', -5, 8)], v3())
  b.run(1 / 60, { jump: true })
  assert.ok(b.hero.push)
  b.run(0.5, {}, () => !!b.hero.air)
  assert.ok(b.hero.air && b.hero.velocity.y > 4)
  assert.equal(b.hero.push, null)
})

test('the floor giving way during a wind-up drops the hero', () => {
  const b = bench([floor('a', -5, 8)], v3())
  b.run(1 / 60, { jump: true })
  drop(b.pieces[0], [])
  b.run(0.5)
  assert.equal(b.hero.push, null)
  assert.ok(b.hero.at.y < -1)
})

test('a wind-up rides along with a moving deck', () => {
  const cart = moving('c', [deck(-2, 2, -2, 2, 0, 0.5)], {
    kind: 'slide',
    pivot: v3(),
    axis: v3(1, 0, 0),
    max: 50,
    kick: 2,
    damping: 0,
  })
  const b = bench([cart], v3())
  release(b.pieces[0], [])
  b.run(1 / 60, { jump: true })
  b.run(0.5, {}, () => !!b.hero.air)
  assert.ok(Math.abs(b.hero.velocity.x - 2) < 1e-6)
  assert.ok(b.hero.at.x > 0.2)
})

test('a leap from standing gathers longer and still arrives', () => {
  const b = bench([floor('a', -5, 8), floor('b', 11, 25)], v3(0, 0, 7.6))
  b.run(1 / 60, { forward: 1, jump: true })
  assert.ok(b.hero.push)
  assert.ok(b.hero.push.length > PUSH.run + 0.05)
  let last = flat(b.hero.velocity)
  let worst = 0
  b.run(0.5, { forward: 1 }, () => {
    worst = Math.max(worst, Math.abs(flat(b.hero.velocity) - last))
    last = flat(b.hero.velocity)
    return !!b.hero.air
  })
  assert.ok(b.hero.air?.target)
  assert.ok(worst < 1.2, `speed changed by ${worst} in one tick`)
  b.run(3, { forward: 1 }, () => b.hero.support === 1)
  assert.equal(b.hero.support, 1)
})

test('the widest gaps can still be crossed at a run', () => {
  for (let i = 0; i < 6; i++) {
    const b = bench([floor('a', -8, 8), floor('b', 12, 25)], v3(0, 0, -i * 0.45))
    b.run(5, { forward: 1 }, () => b.hero.support === 1)
    assert.equal(b.hero.support, 1, `start ${i}`)
  }
})

test('a drop to a much lower floor is taken from the edge', () => {
  const b = bench([floor('a', -8, 8), floor('b', 8.3, 25, -2.5)], v3())
  b.run(5, { forward: 1 }, () => !!b.hero.push)
  assert.ok(b.hero.push)
  assert.ok(b.hero.at.z > 6.6, `pushed off at ${b.hero.at.z}`)
  b.run(3, { forward: 1 }, () => b.hero.support === 1)
  assert.equal(b.hero.support, 1)
})

test('a wind-up does not carry the hero into a wall', () => {
  const wall = still('w', deck(-3, 3, 6, 8, 6, 6, { climb: false }))
  const b = bench([floor('a', -5, 10), wall], v3())
  b.run(5, { forward: 1 }, () => b.hero.at.z > 5.4)
  b.run(0.5, { forward: 1, jump: true }, () => !!b.hero.air)
  assert.ok(b.hero.air)
  assert.ok(b.hero.at.z < 5.8, `inside the wall at ${b.hero.at.z}`)
})

test('waiting for a foot before a deadly gap neither brakes nor runs off', () => {
  let waited = 0
  for (let i = 0; i < 10; i++) {
    const b = bench([floor('a', -10, 8), floor('b', 11, 25)], v3(0, 0, -i * 0.27))
    let fastest = 0
    b.run(5, { forward: 1 }, () => {
      if (b.hero.push) return true
      const s = b.hero.mover.state
      assert.ok(!b.hero.held, 'held before a gap that can be crossed')
      assert.ok(s.speed > fastest - 0.05, `braked from ${fastest} to ${s.speed}`)
      fastest = Math.max(fastest, s.speed)
      if (b.hero.at.z > 8 - (0.5 + s.speed * 0.22) + 0.1) waited++
      return false
    })
    assert.ok(b.hero.push?.aim)
    assert.ok(b.hero.at.z < 8 - 0.3, `pushed off at ${b.hero.at.z}`)
    b.run(3, { forward: 1 }, () => b.hero.support === 1)
    assert.equal(b.hero.support, 1)
  }
  assert.ok(waited > 0)
})
