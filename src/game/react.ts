import { clamp, distance, toWorld, v3 } from '../sim/math.ts'
import type { V3 } from '../sim/math.ts'
import { SEA } from '../sim/pieces.ts'
import type { Piece, SimEvent } from '../sim/types.ts'
import type { World } from '../sim/world.ts'
import type { Follow } from '../view/camera.ts'
import type { Effects } from '../view/effects.ts'
import type { Water } from '../view/water.ts'
import type { Hud } from './hud.ts'
import type { Sound } from './sound.ts'

interface Stagecraft {
  effects: Effects
  follow: Follow
  water: Water
  sound: Sound
  hud: Hud
}

function extent(p: Piece): V3 {
  const b = p.blocks[0]
  return v3((b.max.x - b.min.x) / 2, Math.min(6, (b.max.y - b.min.y) / 2), (b.max.z - b.min.z) / 2)
}

const HINTS: Record<string, string> = {
  'causeway-0': 'Keep running',
  swing: 'Jump onto the swinging deck as it comes close',
  tower: 'The tower is coming down',
  slab: 'Another way opened',
}

export function react(e: SimEvent, world: World, s: Stagecraft): void {
  const near = (at: V3, range = 40): number => clamp(1 - distance(at, world.hero.at) / range)
  switch (e.type) {
    case 'crack': {
      const p = world.pieces[e.piece]
      const x = extent(p)
      const big = p.reach > 6 ? 1.6 : 1
      if (HINTS[p.id]) s.hud.hint(HINTS[p.id])
      if (p.spec.joint?.kind === 'swing') break
      const at = p.spec.joint ? toWorld(p.home, p.spec.joint.pivot) : e.at
      const spread = p.spec.joint ? v3(x.x, 0.5, 0.6) : v3(x.x, x.y * 0.6, x.z)
      s.effects.dust(at, { count: Math.round(12 * big), spread, speed: 2.5, size: 1.8 * big, life: 2.6, alpha: 0.35 })
      s.effects.chips(at, Math.round(22 * big), spread, 3, 0.16 * big)
      s.follow.shake(0.5 * near(e.at) * big)
      s.sound.play('crack', 0.3 + near(e.at, 60))
      break
    }
    case 'impact': {
      const p = world.pieces[e.piece]
      if (p.blocks[0].dress === 'ruin') {
        react({ type: 'splash', at: v3(e.at.x - 4, SEA, e.at.z), strength: 1.5 }, world, s)
        s.effects.dust(v3(e.at.x - 4, SEA + 2, e.at.z), {
          count: 24,
          spread: v3(8, 1, 4),
          speed: 5,
          push: v3(0, 16, 0),
          size: 7,
          life: 3,
          alpha: 0.6,
          white: true,
        })
        break
      }
      const k = clamp(e.strength / 8, 0.15, 1.5)
      const x = extent(p)
      const long = Math.max(x.y, x.z, p.reach * 0.7)
      s.effects.dust(e.at, {
        count: Math.round(8 + 18 * k),
        spread: v3(x.x + 0.5, 1, long),
        speed: 3 + 3 * k,
        size: 1.6 + 1.6 * k,
        life: 2 + 1.2 * k,
        alpha: 0.32,
      })
      s.effects.chips(e.at, Math.round(8 + 25 * k), v3(x.x, 1, long), 3 + 4 * k, 0.2)
      s.follow.shake(k * (0.4 + near(e.at, 50)))
      s.sound.play('impact', k * (0.4 + near(e.at, 60)))
      break
    }
    case 'splash':
      s.water.splash(e.at.x, e.at.z, e.strength)
      s.effects.dust(v3(e.at.x, e.at.y + 1, e.at.z), {
        count: 18,
        spread: v3(3, 0.5, 3),
        speed: 4,
        push: v3(0, 12, 0),
        size: 4,
        life: 2.4,
        alpha: 0.6,
        white: true,
      })
      s.sound.play('splash', 0.4 + e.strength * 0.5)
      break
    case 'leap':
      s.sound.play('leap')
      break
    case 'land':
      if (e.strength > 4) {
        s.effects.dust(v3(e.at.x, e.at.y + 0.15, e.at.z), {
          count: 6,
          spread: v3(0.3, 0.05, 0.3),
          speed: 1.2,
          size: 0.6,
          life: 0.9,
          alpha: 0.25,
        })
        s.sound.play('land', e.strength / 8)
      }
      if (e.strength > 8) s.follow.shake(0.25)
      if (world.pieces[world.hero.support]?.spec.joint?.kind === 'swing') s.hud.hint('Jump as the deck swings forward')
      break
    case 'grab':
      s.effects.dust(e.at, { count: 5, spread: v3(0.4, 0.1, 0.2), speed: 1, size: 0.5, life: 1, alpha: 0.3 })
      s.effects.chips(e.at, 5, v3(0.4, 0.1, 0.2), 1, 0.04)
      s.sound.play('grab')
      break
    case 'fell':
      s.hud.hint('Back to the last safe ground', 2)
      break
    case 'escaped':
      s.sound.play('win')
      break
    default:
      break
  }
}

export function trail(world: World, s: Stagecraft, dt: number): void {
  for (const p of world.pieces) {
    const crumbling = p.phase === 'falling' && p.age < 1.6
    const toppling = p.phase === 'loose' && p.spec.joint?.latch && Math.abs(p.rate) > 0.1
    if (!crumbling && !toppling) continue
    if (Math.random() > dt * (p.blocks[0].dress === 'ruin' ? 5 : 9)) continue
    const x = extent(p)
    const at = toppling && p.spec.joint ? toWorld(p.home, p.spec.joint.pivot) : toWorld(p.pose, p.center)
    s.effects.dust(at, {
      count: 1,
      spread: v3(x.x, 0.6, crumbling ? x.z : 1),
      speed: 1,
      size: 2,
      life: 2.2,
      alpha: 0.22,
    })
    if (Math.random() < 0.5) s.effects.chips(toWorld(p.pose, p.center), 1, x, 1.5, 0.14)
  }
}
