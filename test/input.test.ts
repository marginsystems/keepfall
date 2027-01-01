import assert from 'node:assert/strict'
import test from 'node:test'
import { createKeys } from '../src/input.ts'

test('opposite keys cancel and both layouts work', () => {
  const keys = createKeys()
  keys.press('KeyD')
  keys.press('ArrowUp')
  const c = keys.controls(1)
  assert.deepEqual([c.right, c.forward, c.heading], [1, 1, 1])
  keys.press('KeyA')
  assert.equal(keys.controls(0).right, 0)
})

test('a tap between two steps still jumps once', () => {
  const keys = createKeys()
  keys.press('Space')
  keys.release('Space')
  assert.equal(keys.controls(0).jump, true)
  assert.equal(keys.controls(0).jump, false)
})

test('holding jump does not repeat it', () => {
  const keys = createKeys()
  keys.press('Space')
  keys.controls(0)
  keys.press('Space')
  assert.equal(keys.controls(0).jump, false)
})

test('losing focus lets go of every key', () => {
  const keys = createKeys()
  keys.press('KeyW')
  keys.stick.right = 1
  keys.clear()
  const c = keys.controls(0)
  assert.deepEqual([c.right, c.forward, keys.active()], [0, 0, false])
})

test('other keys stay with the browser', () => {
  assert.equal(createKeys().press('F5'), false)
})
