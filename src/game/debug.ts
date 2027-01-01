import type { PerspectiveCamera, Scene, Vector4 } from 'three'
import { STEP } from '../sim/math.ts'
import type { World } from '../sim/world.ts'
import type { Lighting } from '../view/light.ts'
import type { Optics } from '../view/optics.ts'
import type { Sky } from '../view/sky.ts'
import type { Triple } from '../world/grid.ts'

export interface Fixed {
  eye: Triple
  at: Triple
}

export interface Game {
  world: World
  scene: Scene
  camera: PerspectiveCamera
  optics: Optics
  light: Lighting
  sky: Sky
  auto: boolean
  fixed: Fixed | null
  exposure: number
  tick(): void
  frame(dt: number, t: number, draw?: boolean): void
  begin(auto: boolean, at?: number): void
  place(at: Triple): void
}

export interface Report {
  seconds: number
  outcome: string
  at: Triple
  mode: string
  action: string
  on: string
  mover: string
  falls: number
  calls: number
  triangles: number
  samples: number
  size: [number, number]
  baked: boolean
}

export interface Hook {
  game: Game
  advance(ticks: number, every?: number, draw?: boolean): Report
  shot(quality?: number): string
  report(): Report
  view(eye: Triple | null, at?: Triple): void
  lighting(indirect: number, sun: number): void
}

declare global {
  interface Window {
    keepfall?: Hook
  }
}

export function expose(game: Game): void {
  const energy = game.sky.sun.intensity
  const report = (): Report => {
    const { world, optics } = game
    const h = world.hero
    return {
      seconds: world.seconds,
      outcome: world.outcome,
      at: [h.at.x, h.at.y, h.at.z],
      mode: h.mover.state.mode,
      action: h.mover.state.action,
      on: h.support >= 0 ? world.pieces[h.support].id : '',
      mover: h.mover.name,
      falls: world.falls,
      calls: optics.renderer.info.render.calls,
      triangles: optics.renderer.info.render.triangles,
      samples: optics.samples,
      size: [optics.size.x, optics.size.y],
      baked: game.light.info !== null,
    }
  }
  window.keepfall = {
    game,
    report,
    advance(ticks, every = ticks, draw = true) {
      for (let i = 0; i < ticks; i += every) {
        const n = Math.min(every, ticks - i)
        for (let k = 0; k < n; k++) game.tick()
        game.frame(n * STEP, 1, draw && i + n >= ticks)
      }
      return report()
    },
    shot(quality = 0.9) {
      game.frame(0, 1)
      return game.optics.renderer.domElement.toDataURL('image/jpeg', quality)
    },
    view(eye, at) {
      game.fixed = eye && at ? { eye, at } : null
    },
    lighting(indirect, sun) {
      ;(game.light.uniforms.fieldScale.value as Vector4).w = indirect
      game.sky.sun.intensity = energy * sun
    },
  }
}
