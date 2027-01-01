import { createPilot, steerPilot } from '../src/sim/pilot.ts'
import { createPlainMover } from '../src/sim/plain.ts'
import { createWorld, step } from '../src/sim/world.ts'

const world = createWorld(createPlainMover, undefined, Number(process.argv[2] ?? 0))
const pilot = createPilot()
const name = (b: number): string => world.pieces.find((p) => p.blocks.some((k) => k.index === b))?.id ?? '?'
const limit = Number(process.argv[3] ?? 120)
let last = ''
for (let i = 0; i < limit * 60; i++) {
  const events = step(world, steerPilot(pilot, world))
  const h = world.hero
  const s = h.mover.state
  const route = world.director.route
  const next = route
    ? route
        .slice(0, 2)
        .map((l) => `${l.kind}>${name(l.to)}`)
        .join(' ')
    : 'no way'
  const key = `${h.support >= 0 ? world.pieces[h.support].id : 'air'} ${s.mode} ${s.action} | ${next}`
  const at = [h.at.x, h.at.y, h.at.z].map((v) => v.toFixed(1)).join(' ')
  if (key !== last || i % 300 === 0) console.log(world.seconds.toFixed(2), at, key)
  last = key
  for (const e of events) {
    const extra = 'piece' in e ? world.pieces[e.piece].id : 'carried' in e ? `carried ${e.carried.toFixed(2)} m/s` : ''
    if (e.type !== 'splash') console.log('   *', e.type, extra)
  }
  if (world.outcome === 'escaped' || world.falls > 2) break
}
console.log(world.outcome, world.seconds.toFixed(1), 's, falls', world.falls)
