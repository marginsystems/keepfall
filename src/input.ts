import type { Controls } from './sim/types.ts'

const KEYS: Readonly<Record<string, readonly [axis: 'forward' | 'right', amount: number]>> = {
  KeyW: ['forward', 1],
  ArrowUp: ['forward', 1],
  KeyS: ['forward', -1],
  ArrowDown: ['forward', -1],
  KeyD: ['right', 1],
  ArrowRight: ['right', 1],
  KeyA: ['right', -1],
  ArrowLeft: ['right', -1],
}
const JUMP = ['Space']
const DROP = ['KeyC', 'ControlLeft', 'KeyE']
const WALK = ['ShiftLeft', 'ShiftRight']

export interface Stick {
  forward: number
  right: number
}

export interface Keys {
  stick: Stick
  press(code: string): boolean
  release(code: string): void
  clear(): void
  active(): boolean
  controls(heading: number): Controls
}

const bound = (v: number): number => Math.max(-1, Math.min(1, v))

export function createKeys(): Keys {
  const held = new Set<string>()
  let jump = false
  let drop = false
  const stick = { forward: 0, right: 0 }
  return {
    stick,
    press(code) {
      if (JUMP.includes(code)) jump = jump || !held.has(code)
      else if (DROP.includes(code)) drop = drop || !held.has(code)
      else if (!(code in KEYS) && !WALK.includes(code)) return false
      held.add(code)
      return true
    },
    release(code) {
      held.delete(code)
    },
    clear() {
      held.clear()
      jump = drop = false
      stick.forward = stick.right = 0
    },
    active: () => held.size > 0 || jump || Math.hypot(stick.forward, stick.right) > 0.2,
    controls(heading) {
      const c: Controls = { forward: stick.forward, right: stick.right, heading, jump, drop, walk: false }
      for (const code of held) {
        if (WALK.includes(code)) c.walk = true
        const k = KEYS[code]
        if (k) c[k[0]] += k[1]
      }
      c.forward = bound(c.forward)
      c.right = bound(c.right)
      jump = drop = false
      return c
    },
  }
}
