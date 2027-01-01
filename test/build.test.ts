import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import test from 'node:test'
import { createLevel } from '../src/sim/level.ts'
import { buildWorld } from '../src/world/build.ts'
import { GRID } from '../src/world/grid.ts'

const level = createLevel()
const world = buildWorld(level.pieces)

test('every surface of the world is finite and inside the light atlas', () => {
  for (const p of [...world.fixed, ...[...world.moving.values()].flat()]) {
    assert.ok(p.position.every(Number.isFinite), p.surface)
    assert.ok(p.normal.every(Number.isFinite), p.surface)
    assert.ok(
      p.index.every((i) => i < p.position.length / 3),
      p.surface,
    )
    if (p.light)
      assert.ok(
        p.light.every((v) => v >= 0 && v <= 1),
        p.surface,
      )
  }
})

test('the baked light belongs to this world', () => {
  const info = JSON.parse(readFileSync('public/world/light.json', 'utf8')) as typeof GRID & { stamp: string }
  assert.equal(info.stamp, world.stamp, 'The world changed. Run tools/bake/build.sh.')
  assert.deepEqual(info.counts, GRID.counts)
  const [x, y, z] = GRID.counts
  assert.equal(statSync('public/world/probes.bin').size, x * y * z * 8)
})

test('every model the scenery uses is shipped', () => {
  for (const p of world.scenery.props) assert.ok(existsSync(`public/world/models/${p.model}.glb`), p.model)
})
