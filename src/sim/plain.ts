import { canPush, flightPhase, planStride, pushPhase, strideOn } from './gait.ts'
import type { Stride } from './gait.ts'
import type { Ground, Proxy } from './ground.ts'
import { STEP, ahead, clamp, ease, heading, lerp, smooth, v3, wrap } from './math.ts'
import type { V3 } from './math.ts'
import { HANG } from './mover.ts'
import type { Drive, Flight, Landing, Ledge, Mover, MoverState, Stance, Windup } from './mover.ts'

export type PlainMove = 'step' | 'vault' | 'mantle' | 'reach' | 'hang' | 'pull' | 'roll' | 'absorb'

interface Act {
  move: PlainMove
  from: V3
  to: V3
  edge: V3
  yaw: number
  time: number
  length: number
  block: number
  exit: number
}

const LENGTHS: Record<PlainMove, number> = {
  step: 0.45,
  vault: 0.75,
  mantle: 1.15,
  reach: 0.55,
  hang: Infinity,
  pull: 1.2,
  roll: 0.85,
  absorb: 0.45,
}

function find(ground: Ground, s: MoverState, dir: number, far: number): Act | null {
  const f = ahead(dir)
  for (let t = 0.2; t <= far; t += 0.1) {
    const x = s.x + f.x * t
    const z = s.z + f.z * t
    for (const box of ground.proxies) {
      if (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) continue
      const h = box.max.y - s.y
      if (h < 0.4 || box.min.y > s.y + 0.3) continue
      if (!box.climb || h > 3.25) return null
      return plan(ground, s, box, f, h)
    }
  }
  return null
}

function plan(ground: Ground, s: MoverState, box: Proxy, f: V3, h: number): Act | null {
  const alongX = Math.abs(f.x) > Math.abs(f.z)
  const yaw = alongX ? (f.x > 0 ? Math.PI / 2 : -Math.PI / 2) : f.z > 0 ? 0 : Math.PI
  const n = ahead(yaw)
  const edge = alongX
    ? v3(n.x > 0 ? box.min.x : box.max.x, box.max.y, clamp(s.z, box.min.z + 0.4, box.max.z - 0.4))
    : v3(clamp(s.x, box.min.x + 0.4, box.max.x - 0.4), box.max.y, n.z > 0 ? box.min.z : box.max.z)
  const depth = alongX ? box.max.x - box.min.x : box.max.z - box.min.z
  const at = (d: number, y: number): V3 => v3(edge.x + n.x * d, y, edge.z + n.z * d)
  const from = v3(s.x, s.y, s.z)
  const make = (move: PlainMove, to: V3, exit: number): Act => ({
    move,
    from,
    to,
    edge,
    yaw,
    time: 0,
    length: LENGTHS[move],
    block: box.block,
    exit,
  })
  if (h <= 1.15 && depth <= 0.75) {
    const to = at(depth + 1.1, s.y)
    to.y = ground.surface(to.x, to.z, s.y + 0.4)
    return Math.abs(to.y - s.y) < 0.7 ? make('vault', to, Math.max(3, s.speed * 0.8)) : null
  }
  const top = at(Math.min(0.7, depth / 2), box.max.y)
  if (ground.surface(top.x, top.z, top.y + 1.7) > top.y + 0.2) return null
  if (h <= 0.75) return make('step', at(Math.min(1.2, depth / 2), box.max.y), Math.max(2.5, s.speed * 0.8))
  if (h <= 2.05) return make('mantle', top, 2)
  return make('reach', at(-HANG.out, box.max.y - HANG.below), 0)
}

function pathOf(a: Act, u: number): V3 {
  const n = ahead(a.yaw)
  const wall = v3(a.edge.x - n.x * 0.4, 0, a.edge.z - n.z * 0.4)
  switch (a.move) {
    case 'vault':
      return v3(
        lerp(a.from.x, a.to.x, u),
        lerp(a.from.y, a.to.y, u) + Math.sin(Math.PI * u) * (a.edge.y - a.from.y) * 0.75,
        lerp(a.from.z, a.to.z, u),
      )
    case 'mantle':
    case 'pull': {
      const up = smooth(u / 0.65)
      const over = smooth((u - 0.45) / 0.55)
      const near = smooth(u / 0.3)
      const x = lerp(a.from.x, wall.x, near)
      const z = lerp(a.from.z, wall.z, near)
      return v3(lerp(x, a.to.x, over), lerp(a.from.y, a.to.y, up), lerp(z, a.to.z, over))
    }
    case 'reach':
      return v3(
        lerp(a.from.x, a.to.x, smooth(u)),
        lerp(a.from.y, a.to.y, 1 - (1 - u) ** 2),
        lerp(a.from.z, a.to.z, smooth(u)),
      )
    default:
      return v3(lerp(a.from.x, a.to.x, u), lerp(a.from.y, a.to.y, smooth(u)), lerp(a.from.z, a.to.z, u))
  }
}

interface PlainMover extends Mover {
  readonly act: { move: PlainMove; u: number; edge: V3 } | null
  readonly flight: Flight | null
  readonly windup: Windup | null
  readonly phase: number
  readonly stride: Stride | null
}

export function createPlainMover(ground: Ground): PlainMover {
  const s: MoverState = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    vx: 0,
    vz: 0,
    speed: 0,
    mode: 'ground',
    action: 'idle',
    holds: -1,
    grip: null,
    ready: true,
  }
  let act: Act | null = null
  let flight: Flight | null = null
  let windup: Windup | null = null
  let phase = 0
  let stride: Stride | null = null
  let pushed = 0

  const begin = (a: Act): void => {
    act = a
    s.mode = a.move === 'hang' ? 'hang' : a.move === 'roll' || a.move === 'absorb' ? 'recover' : 'climb'
    s.action = a.move
    s.holds = a.block
    s.grip = a.block >= 0 ? a.edge : null
  }
  const finish = (exit: number): void => {
    act = null
    s.mode = 'ground'
    s.holds = -1
    s.grip = null
    s.vx = Math.sin(s.yaw) * exit
    s.vz = Math.cos(s.yaw) * exit
    s.speed = exit
  }
  const hangAt = (edge: V3, yaw: number, block: number): void => {
    const n = ahead(yaw)
    const p = v3(edge.x - n.x * HANG.out, edge.y - HANG.below, edge.z - n.z * HANG.out)
    Object.assign(s, p, { yaw, vx: 0, vz: 0, speed: 0 })
    begin({ move: 'hang', from: p, to: p, edge, yaw, time: 0, length: Infinity, block, exit: 0 })
  }

  function run(d: Drive): void {
    const n = Math.min(1, Math.hypot(d.forward, d.right))
    const dir = d.heading + Math.atan2(-d.right, d.forward)
    const pace = n > 0.1 ? n * (d.walk ? 1.5 : 5.3) : 0
    if (n > 0.3 && (d.jump || s.speed > 2.5 || pushed > 0.25)) {
      const a = find(ground, s, dir, s.speed > 2.5 ? 1.6 : 0.9)
      if (a && (a.move !== 'reach' || s.speed > 2.5 || d.jump || pushed > 0.25)) {
        pushed = 0
        begin(a)
        return
      }
    } else if (d.jump) {
      const a = find(ground, s, s.yaw, 0.9)
      if (a) {
        begin(a)
        return
      }
    }
    const k = ease(pace > s.speed ? 7 : 10)
    s.vx += (Math.sin(dir) * pace - s.vx) * k
    s.vz += (Math.cos(dir) * pace - s.vz) * k
    const to = ground.move({ x: s.x + s.vx * STEP, z: s.z + s.vz * STEP }, s.y)
    s.vx = (to.x - s.x) / STEP
    s.vz = (to.z - s.z) / STEP
    s.x = to.x
    s.z = to.z
    s.speed = Math.hypot(s.vx, s.vz)
    pushed = n > 0.5 && s.speed < 0.8 ? pushed + STEP : 0
    const floor = ground.surface(s.x, s.z, s.y + 0.45)
    if (s.y - floor <= 0.5) s.y = floor
    if (n > 0.1) s.yaw = wrap(s.yaw + wrap(dir - s.yaw) * ease(12))
    s.action = s.speed < 0.2 ? 'idle' : s.speed < 2.2 ? 'walk' : 'run'
    phase = strideOn(phase, s.speed)
    s.ready = canPush(phase, s.speed)
  }

  function perform(a: Act, d: Drive): void {
    a.time += STEP
    if (a.move === 'hang') {
      const n = Math.hypot(d.forward, d.right)
      const dir = d.heading + Math.atan2(-d.right, d.forward)
      const toward = n > 0.4 ? Math.cos(dir - a.yaw) : 0
      const side = n > 0.4 ? Math.sin(dir - a.yaw) : 0
      const f = ahead(a.yaw)
      if ((toward > 0.5 || d.jump) && a.time > 0.35) {
        const to = v3(a.edge.x + f.x * 0.7, a.edge.y, a.edge.z + f.z * 0.7)
        begin({ ...a, move: 'pull', from: v3(s.x, s.y, s.z), to, time: 0, length: LENGTHS.pull, exit: 2 })
      } else if (Math.abs(side) > 0.6) {
        const box = ground.proxies.find((b) => b.block === a.block)
        const m = (side > 0 ? 1 : -1) * 0.9 * STEP
        const e = v3(a.edge.x + f.z * m, a.edge.y, a.edge.z - f.x * m)
        if (box) {
          if (Math.abs(f.x) > 0.5) e.z = clamp(e.z, box.min.z + 0.45, box.max.z - 0.45)
          else e.x = clamp(e.x, box.min.x + 0.45, box.max.x - 0.45)
        }
        s.x += e.x - a.edge.x
        s.z += e.z - a.edge.z
        a.edge = e
        s.grip = e
      }
      return
    }
    const u = Math.min(1, a.time / a.length)
    const p = pathOf(a, u)
    s.vx = (p.x - s.x) / STEP
    s.vz = (p.z - s.z) / STEP
    s.speed = Math.hypot(s.vx, s.vz)
    Object.assign(s, p)
    s.yaw = wrap(s.yaw + wrap(a.yaw - s.yaw) * ease(14))
    if (u < 1) return
    s.yaw = a.yaw
    if (a.move === 'reach') hangAt(a.edge, a.yaw, a.block)
    else finish(a.exit)
  }

  return {
    name: 'plain',
    state: s,
    get act() {
      return act ? { move: act.move, u: Math.min(1, act.time / act.length), edge: act.edge } : null
    },
    get flight() {
      return flight
    },
    get windup() {
      return windup
    },
    get phase() {
      return phase
    },
    get stride() {
      return stride
    },
    reset(at: Stance) {
      flight = windup = stride = null
      phase = 0
      s.ready = true
      pushed = 0
      Object.assign(s, at)
      finish(0)
      s.action = 'idle'
    },
    step(d) {
      if (act) perform(act, d)
      else run(d)
    },
    windUp(w) {
      if (!windup) stride = s.speed > 2 ? planStride(phase) : null
      if (stride) phase = pushPhase(stride, w.clock / w.length)
      windup = w
      Object.assign(s, w.at)
      s.vx = w.velocity.x
      s.vz = w.velocity.z
      s.speed = Math.hypot(s.vx, s.vz)
      if (Math.hypot(w.launch.x, w.launch.z) > 1)
        s.yaw = wrap(s.yaw + wrap(heading(w.launch.x, w.launch.z) - s.yaw) * ease(12))
      s.action = 'push'
    },
    takeOff(f, pushed) {
      finish(0)
      if (!pushed || !windup) stride = null
      windup = null
      flight = f
      s.mode = 'air'
      s.action = 'air'
    },
    fly(f) {
      flight = f
      if (stride) phase = flightPhase(stride, f.clock / Math.max(0.3, f.clock + f.left))
      Object.assign(s, f.at)
      s.vx = f.velocity.x
      s.vz = f.velocity.z
      s.speed = Math.hypot(s.vx, s.vz)
      if (s.speed > 1) s.yaw = wrap(s.yaw + wrap(heading(s.vx, s.vz) - s.yaw) * ease(8))
    },
    land(l: Landing) {
      flight = null
      if (stride) phase = flightPhase(stride, 1)
      stride = null
      Object.assign(s, { x: l.x, y: l.y, z: l.z, yaw: l.yaw, vx: l.vx, vz: l.vz })
      s.speed = Math.hypot(l.vx, l.vz)
      finish(s.speed)
      const from = v3(l.x, l.y, l.z)
      if (l.drop > 2.1 && l.running && s.speed > 1.7) {
        const to = v3(l.x + Math.sin(l.yaw) * 2.6, l.y, l.z + Math.cos(l.yaw) * 2.6)
        if (Math.abs(ground.surface(to.x, to.z, l.y + 0.4) - l.y) < 0.3)
          begin({ move: 'roll', from, to, edge: from, yaw: l.yaw, time: 0, length: LENGTHS.roll, block: -1, exit: 3.5 })
      }
      if (!act && l.drop > 1.6)
        begin({
          move: 'absorb',
          from,
          to: from,
          edge: from,
          yaw: l.yaw,
          time: 0,
          length: LENGTHS.absorb,
          block: -1,
          exit: 0,
        })
    },
    grab(l: Ledge) {
      flight = stride = null
      hangAt(l.at, l.yaw, l.block)
    },
  }
}
