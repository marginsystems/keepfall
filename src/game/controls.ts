import type { Keys } from '../input.ts'
import { find } from './hud.ts'

interface Look {
  x: number
  y: number
}

interface Hands {
  takeLook(): Look
}

interface Bindings {
  canvas: HTMLCanvasElement
  keys: Keys
  start: () => void
  key: (code: string) => void
}

export function bindControls({ canvas, keys, start, key }: Bindings): Hands {
  const look = { x: 0, y: 0 }
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.altKey) return
    if (e.target instanceof HTMLButtonElement && (e.code === 'Enter' || e.code === 'Space')) return
    if (keys.press(e.code)) {
      e.preventDefault()
      start()
    } else if (!e.repeat) key(e.code)
  })
  window.addEventListener('keyup', (e) => keys.release(e.code))
  window.addEventListener('blur', () => keys.clear())

  let drag = -1
  let lx = 0
  let ly = 0
  canvas.addEventListener('pointerdown', (e) => {
    canvas.focus()
    if (drag >= 0) return
    drag = e.pointerId
    lx = e.clientX
    ly = e.clientY
    canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== drag) return
    const k = e.pointerType === 'touch' ? 1.8 : 1.3
    look.x += (e.clientX - lx) * k
    look.y += (e.clientY - ly) * k
    lx = e.clientX
    ly = e.clientY
  })
  const up = (e: PointerEvent): void => {
    if (e.pointerId === drag) drag = -1
  }
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)

  const pad = find('#pad', HTMLElement)
  const knob = find('#pad i', HTMLElement)
  const steer = (e: PointerEvent): void => {
    const r = pad.getBoundingClientRect()
    let x = (e.clientX - r.left - r.width / 2) / (r.width / 2.4)
    let y = (e.clientY - r.top - r.height / 2) / (r.height / 2.4)
    const n = Math.hypot(x, y)
    if (n > 1) {
      x /= n
      y /= n
    }
    keys.stick.right = x
    keys.stick.forward = -y
    knob.style.transform = `translate(${x * 40}px, ${y * 40}px)`
  }
  pad.addEventListener('pointerdown', (e) => {
    pad.setPointerCapture(e.pointerId)
    steer(e)
  })
  pad.addEventListener('pointermove', (e) => {
    if (pad.hasPointerCapture(e.pointerId)) steer(e)
  })
  const release = (): void => {
    keys.stick.right = keys.stick.forward = 0
    knob.style.transform = ''
  }
  pad.addEventListener('pointerup', release)
  pad.addEventListener('pointercancel', release)
  for (const [id, code] of [
    ['#jump', 'Space'],
    ['#drop', 'KeyC'],
  ]) {
    const b = find(id, HTMLButtonElement)
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault()
      keys.press(code)
    })
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => keys.release(code))
  }

  const held = new Map<string, boolean>()
  let steering = false
  const button = (code: string, down: boolean): void => {
    if (down === (held.get(code) ?? false)) return
    held.set(code, down)
    if (down) {
      start()
      keys.press(code)
    } else keys.release(code)
  }
  return {
    takeLook() {
      const g = navigator.getGamepads?.().find((p) => p?.connected)
      if (g) {
        const [x, y, rx, ry] = [0, 1, 2, 3].map((i) => {
          const v = g.axes[i] ?? 0
          return Math.abs(v) < 0.15 ? 0 : v
        })
        if (x || y) start()
        if (x || y || steering) {
          keys.stick.right = x
          keys.stick.forward = -y
          steering = x !== 0 || y !== 0
        }
        look.x += rx * 14
        look.y += ry * 10
        button('Space', g.buttons[0]?.pressed ?? false)
        button('KeyC', g.buttons[1]?.pressed ?? false)
      }
      const out = { ...look }
      look.x = look.y = 0
      return out
    },
  }
}
