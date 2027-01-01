import { AnimationMixer, LoopOnce, LoopRepeat, Vector3 } from 'three'
import type { AnimationAction, AnimationClip, Object3D } from 'three'
import { clamp, ease, lerp, smooth, wrap } from '../sim/math.ts'
import type { V3 } from '../sim/math.ts'
import type { Mover } from '../sim/mover.ts'
import { createPlainMover } from '../sim/plain.ts'
import type { PlainMove } from '../sim/plain.ts'
import type { Actor, ActorSource } from './actor.ts'
import { createKick } from './kick.ts'
import type { Limb } from './kick.ts'
import { bone, bonesOf, fitClip, reach } from './rig.ts'

interface Take {
  clip: string
  from: number
  to: number
  grip: [number, number]
}

const TAKES: Record<PlainMove, Take> = {
  step: { clip: 'ClimbUp_1m', from: 0.1, to: 0.67, grip: [2, 2] },
  vault: { clip: 'ClimbUp_1m', from: 0.05, to: 0.67, grip: [0.15, 0.5] },
  mantle: { clip: 'ClimbUp_1m', from: 0, to: 0.67, grip: [0.05, 0.6] },
  reach: { clip: 'Jump_Loop', from: 0, to: 0.6, grip: [0.4, 2] },
  hang: { clip: 'Jump_Loop', from: 0, to: 0.3, grip: [-1, 2] },
  pull: { clip: 'ClimbUp_1m', from: -0.25, to: 0.67, grip: [-1, 0.55] },
  roll: { clip: 'Roll', from: 0.1, to: 1.15, grip: [2, 2] },
  absorb: { clip: 'Jump_Land', from: 0.05, to: 0.6, grip: [2, 2] },
}

export function createPlainActor({ character, ground }: ActorSource, source: Object3D, clips: AnimationClip[]): Actor {
  const inner = createPlainMover(ground)
  const s = inner.state
  const was = { x: 0, y: 0, z: 0, yaw: 0 }
  const mark = (): void => {
    was.x = s.x
    was.y = s.y
    was.z = s.z
    was.yaw = s.yaw
  }
  const mover: Mover = {
    name: inner.name,
    state: s,
    reset(at) {
      inner.reset(at)
      kick.stop()
      mark()
    },
    step(d) {
      mark()
      inner.step(d)
    },
    windUp(w) {
      mark()
      inner.windUp(w)
    },
    takeOff(f, pushed) {
      if (!pushed) kick.stop()
      inner.takeOff(f, pushed)
    },
    fly(f) {
      mark()
      inner.fly(f)
    },
    land(l) {
      mark()
      inner.land(l)
    },
    grab(l) {
      mark()
      inner.grab(l)
    },
  }

  const mixer = new AnimationMixer(character)
  const actions = new Map<string, AnimationAction>()
  const weights = new Map<string, number>()
  for (const clip of clips) {
    const action = mixer.clipAction(fitClip(clip, source, character))
    action.setLoop(clip.name.includes('Loop') ? LoopRepeat : LoopOnce, Infinity)
    action.clampWhenFinished = true
    action.play()
    action.setEffectiveWeight(0)
    actions.set(clip.name, action)
    weights.set(clip.name, clip.name === 'Idle_Loop' ? 1 : 0)
  }
  const act = (name: string): AnimationAction => {
    const found = actions.get(name)
    if (!found) throw Error(`No clip ${name}`)
    return found
  }

  const bones = bonesOf(character)
  const limb = (a: string, b: string, c: string, side: number): Limb => {
    const end = side > 0 ? '_l' : '_r'
    return { upper: bone(bones, a + end), lower: bone(bones, b + end), end: bone(bones, c + end), side }
  }
  const arms = [1, -1].map((k) => limb('upperarm', 'lowerarm', 'hand', k))
  const legs = [1, -1].map((k) => limb('thigh', 'calf', 'foot', k))
  const kick = createKick(character, bones, legs)
  const kept = [...[...arms, ...legs].flatMap((l) => [l.upper, l.lower]), ...kick.bones]
  const saved = kept.map((b) => b.quaternion.clone())
  const target = new Vector3()
  const pole = new Vector3()
  const edge = new Vector3()
  let grip = 0
  let brace = 0
  let clock = 0
  let fresh = true

  const place = (
    l: Limb,
    across: number,
    up: number,
    ahead: number,
    px: number,
    py: number,
    pz: number,
    share: number,
  ): void => {
    const f = { x: Math.sin(character.rotation.y), z: Math.cos(character.rotation.y) }
    target.set(edge.x + f.z * across * l.side + f.x * ahead, edge.y + up, edge.z - f.x * across * l.side + f.z * ahead)
    pole.set(f.z * px * l.side + f.x * pz, py, -f.x * px * l.side + f.z * pz)
    const up3 = character.parent
    if (up3) {
      up3.localToWorld(target)
      pole.transformDirection(up3.matrixWorld)
    }
    reach(l.upper, l.lower, l.end, target, pole, share)
  }

  function choose(): Map<string, number> {
    const want = new Map<string, number>()
    const now = inner.act
    if (now) {
      const take = TAKES[now.move]
      const action = act(take.clip)
      action.time =
        now.move === 'hang' ? 0.3 + 0.25 * Math.sin(clock * 1.3) : Math.max(0, lerp(take.from, take.to, now.u))
      want.set(take.clip, 1)
      return want
    }
    const leap = kick.mix(inner.windup, inner.flight, inner.stride, want)
    if (leap !== null) {
      act('Jump_Start').time = leap
      act('Jog_Fwd_Loop').time = inner.phase * act('Jog_Fwd_Loop').getClip().duration
      return want
    }
    if (inner.flight) {
      const f = inner.flight
      if (f.clock < 0.35) {
        act('Jump_Start').time = 0.12 + f.clock
        want.set('Jump_Start', 1)
      } else {
        const name = f.velocity.y < -9 ? 'NinjaJump_Idle_Loop' : 'Jump_Loop'
        act(name).time = f.clock % act(name).getClip().duration
        want.set(name, 1)
      }
      return want
    }
    const moving = smooth(s.speed / 0.8)
    const run = smooth((s.speed - 1.6) / 1.8)
    const phase = inner.phase
    act('Walk_Loop').time = phase * act('Walk_Loop').getClip().duration
    act('Jog_Fwd_Loop').time = phase * act('Jog_Fwd_Loop').getClip().duration
    act('Idle_Loop').time = clock % act('Idle_Loop').getClip().duration
    want.set('Idle_Loop', 1 - moving)
    want.set('Walk_Loop', moving * (1 - run))
    want.set('Jog_Fwd_Loop', moving * run)
    return want
  }

  function hold(dt: number): void {
    const now = inner.act
    let want = 0
    let feet = 0
    let at: V3 | null = null
    if (now) {
      const [on, off] = TAKES[now.move].grip
      want = now.u >= on && now.u <= off ? 1 : 0
      feet = now.move === 'hang' || (now.move === 'pull' && now.u < 0.35) ? 1 : 0
      at = now.edge
    } else if (inner.flight?.reach) {
      at = inner.flight.reach
      want = clamp(1 - inner.flight.left / 0.35)
    }
    if (at) edge.set(at.x, at.y, at.z)
    grip += (want - grip) * ease(16, dt)
    brace += (feet - brace) * ease(10, dt)
    for (const l of arms) place(l, 0.26, 0.03, -0.04, 0.6, -1, -0.3, grip)
    for (const l of legs) place(l, 0.17, l.side > 0 ? -1.5 : -1.72, -0.12, 0.3, 0.2, 1, brace)
  }

  return {
    root: character,
    mover,
    show(blend, dt) {
      clock += dt
      kept.forEach((b, i) => b.quaternion.copy(saved[i]))
      kick.restore()
      character.position.set(lerp(was.x, s.x, blend), lerp(was.y, s.y, blend), lerp(was.z, s.z, blend))
      character.rotation.y = was.yaw + wrap(s.yaw - was.yaw) * blend
      const want = choose()
      const k = fresh ? 1 : ease(inner.windup ? 24 : inner.act ? 16 : 12, dt)
      fresh = false
      let total = 0
      for (const [name, w] of weights) {
        const next = w + ((want.get(name) ?? 0) - w) * k
        weights.set(name, next)
        total += next
      }
      for (const [name, action] of actions) action.setEffectiveWeight((weights.get(name) ?? 0) / Math.max(total, 1e-6))
      mixer.update(0)
      kept.forEach((b, i) => saved[i].copy(b.quaternion))
      character.updateMatrixWorld(true)
      kick.apply(inner.windup, inner.flight, inner.stride, dt)
      hold(dt)
    },
  }
}
