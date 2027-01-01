import assert from 'node:assert/strict'
import test from 'node:test'
import { LEAP, arcAt, flatten, leapReach, planArc } from '../src/sim/flight.ts'
import { distance, flat, v3 } from '../src/sim/math.ts'

test('a short leap flies flatter and still lands on its spot', () => {
  const to = v3(0, 0, 2.5)
  const arc = planArc(v3(), to, 5)
  assert.ok(arc)
  const low = flatten(v3(), to, arc)
  assert.ok(low.time < arc.time)
  assert.ok(low.velocity.y < arc.velocity.y)
  assert.ok(flat(low.velocity) - flat(arc.velocity) < 0.61)
  assert.ok(distance(arcAt(v3(), low.velocity, low.time), to) < 1e-9)
})

test('flattening keeps the reach and the top speed', () => {
  const reach = leapReach(0)
  assert.ok(Math.abs(reach - 5.88) < 0.01, `reach ${reach}`)
  const to = v3(0, 0, reach - 0.05)
  const arc = planArc(v3(), to, 5)
  assert.ok(arc)
  assert.ok(flat(flatten(v3(), to, arc).velocity) <= LEAP.most + 1e-6)
})
