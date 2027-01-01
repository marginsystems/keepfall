import assert from 'node:assert/strict'
import test from 'node:test'
import { canPush, flightPhase, planStride, pushPhase, strideOn } from '../src/sim/gait.ts'

const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9

test('a stride planned when a foot is ready pushes forward and lands on the other foot', () => {
  let ready = 0
  for (let i = 0; i < 100; i++) {
    const phase = i / 100
    if (!canPush(phase, 5)) continue
    ready++
    const s = planStride(phase)
    assert.ok(s.off > s.from && s.off - s.from < 0.35, `from ${phase} to ${s.off}`)
    assert.ok(near(pushPhase(s, 1), flightPhase(s, 0)))
    assert.ok(near(flightPhase(s, 1), s.left ? 0.5 : 0))
  }
  assert.ok(ready > 20)
})

test('the left foot pushes at the start of the cycle', () => {
  assert.ok(planStride(0.95).left)
  assert.ok(planStride(0.02).left)
  assert.ok(!planStride(0.48).left)
})

test('the gait moves on with speed and stays in one cycle', () => {
  assert.ok(near(strideOn(0.3, 0), 0.3))
  const next = strideOn(0.999, 5)
  assert.ok(next >= 0 && next < 0.1)
  assert.ok(canPush(0.3, 0))
})
