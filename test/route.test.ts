import assert from 'node:assert/strict'
import test from 'node:test'
import { box, deck, moving, still } from '../src/sim/build.ts'
import { createDirector, direct, keepsWay } from '../src/sim/director.ts'
import type { Trigger } from '../src/sim/director.ts'
import { v3 } from '../src/sim/math.ts'
import { createPieces, release } from '../src/sim/pieces.ts'
import { graphOf, path } from '../src/sim/route.ts'
import type { PieceSpec, SimEvent } from '../src/sim/types.ts'

const floor = (id: string, z0: number, z1: number, top = 0, x = 0): PieceSpec =>
  still(id, deck(x - 2, x + 2, z0, z1, top, 6))
const kinds = (specs: PieceSpec[]): string[] | null => {
  const pieces = createPieces(specs)
  const last = pieces[pieces.length - 1].blocks[0].index
  return path(graphOf(pieces), 0, new Set([last]))?.map((l) => l.kind) ?? null
}

test('each kind of crossing is recognised', () => {
  assert.deepEqual(kinds([floor('a', 0, 5), floor('b', 5, 10)]), ['walk'])
  assert.deepEqual(kinds([floor('a', 0, 5), floor('b', 5, 10, 1.5)]), ['climb'])
  assert.deepEqual(kinds([floor('a', 0, 5), floor('b', 5, 10, -2)]), ['drop'])
  assert.deepEqual(kinds([floor('a', 0, 5), floor('b', 7, 12)]), ['leap'])
  assert.deepEqual(kinds([floor('a', 0, 5), floor('b', 8, 13, 1.8)]), ['grab'])
  assert.equal(kinds([floor('a', 0, 5), floor('b', 20, 25)]), null)
})

test('a fallen tower becomes a bridge', () => {
  const tower = moving('t', [box(-1.5, 1.5, 17, 20, -3, 9, 'wall')], {
    pivot: v3(0, -3, 17),
    axis: v3(-1, 0, 0),
    max: Math.PI / 2,
    kick: 0.5,
    latch: true,
  })
  const pieces = createPieces([floor('a', 0, 5), tower, floor('b', 17, 25)])
  assert.equal(path(graphOf(pieces), 0, new Set([2])), null)
  release(pieces[1], [])
  assert.deepEqual(
    path(graphOf(pieces), 0, new Set([2]))?.map((l) => l.to),
    [1, 2],
  )
})

const fork = [floor('a', 0, 5), floor('left', 5, 15), floor('b', 15, 20)]
const watch = { at: v3(0, 0, 2), support: 0, block: 0, holding: false }

test('a guarded collapse waits while it would cut the only way', () => {
  const t: Trigger = { id: 'x', cue: { on: 'reach', z: 0 }, drop: ['left'], guard: true }
  const pieces = createPieces(fork)
  const d = createDirector(pieces, [t], ['b'])
  assert.equal(keepsWay(d, pieces, t, 0), false)
  for (let i = 0; i < 60; i++) direct(d, pieces, watch, [])
  assert.equal(pieces[1].phase, 'held')

  const spare = createPieces([...fork, floor('side', 5, 15, 0, 3)])
  const e = createDirector(spare, [t], ['b'])
  direct(e, spare, watch, [])
  assert.equal(spare[1].phase, 'falling')
})

test('being stranded opens the rescue', () => {
  const rescue = moving('r', [deck(-2, 2, 5, 15, 0, 1)], {
    kind: 'slide',
    pivot: v3(0, 0, 5),
    axis: v3(0, 1, 0),
    start: 20,
    min: 0,
    max: 20,
    latch: true,
  })
  const pieces = createPieces([...fork, rescue])
  const d = createDirector(
    pieces,
    [
      { id: 'x', cue: { on: 'reach', z: 0 }, drop: ['left'] },
      { id: 'r', cue: { on: 'stranded', z: 0 }, loosen: ['r'] },
    ],
    ['b'],
  )
  const events: SimEvent[] = []
  for (let i = 0; i < 60; i++) direct(d, pieces, watch, events)
  assert.ok(events.some((e) => e.type === 'rescue'))
  assert.equal(d.route?.[0].to, 3)
})
