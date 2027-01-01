export type Screen = 'loading' | 'title' | 'play' | 'end' | 'film'

export function find<T extends HTMLElement>(selector: string, type: new () => T): T {
  const element = document.querySelector(selector)
  if (!(element instanceof type)) throw Error(`The page has no ${selector}`)
  return element
}

function clockText(seconds: number): string {
  const tenths = Math.floor(seconds * 10)
  const m = Math.floor(tenths / 600)
  const s = Math.floor((tenths % 600) / 10)
  return `${m}:${String(s).padStart(2, '0')}.${tenths % 10}`
}

export interface Hud {
  screen: Screen
  show(screen: Screen): void
  progress(share: number): void
  fail(message: string): void
  time(seconds: number, along: number): void
  hint(text: string, seconds?: number): void
  tick(dt: number): void
  result(seconds: number, falls: number): void
  sound(on: boolean): void
}

export function createHud(): Hud {
  const progress = find('#progress', HTMLElement)
  const status = find('#status', HTMLElement)
  const clock = find('#clock', HTMLElement)
  const along = find('#along', HTMLElement)
  const hint = find('#hint', HTMLElement)
  const result = find('#result', HTMLElement)
  const sound = find('#sound', HTMLButtonElement)
  let left = 0
  let shown = ''
  const hud: Hud = {
    screen: 'loading',
    show(screen) {
      hud.screen = screen
      document.body.dataset.state = screen
      if (screen !== 'play') {
        left = 0
        hint.classList.remove('shown')
      }
    },
    progress(share) {
      progress.style.width = `${Math.round(share * 100)}%`
    },
    fail(message) {
      hud.show('loading')
      status.textContent = message
    },
    time(seconds, share) {
      const text = clockText(seconds)
      if (text === shown) return
      shown = text
      clock.textContent = text
      along.style.width = `${Math.round(Math.min(1, Math.max(0, share)) * 100)}%`
    },
    hint(text, seconds = 3) {
      if (hud.screen !== 'play') return
      hint.textContent = text
      hint.classList.add('shown')
      left = seconds
    },
    tick(dt) {
      if (left > 0 && (left -= dt) <= 0) hint.classList.remove('shown')
    },
    result(seconds, falls) {
      result.textContent = `${clockText(seconds)}${falls ? `, ${falls} ${falls === 1 ? 'fall' : 'falls'}` : ', without a fall'}`
    },
    sound(on) {
      sound.textContent = on ? 'Sound on' : 'Sound off'
      sound.setAttribute('aria-pressed', String(on))
    },
  }
  return hud
}
