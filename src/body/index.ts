import { loadActor } from 'virtual:local-actor'
import type { Loader } from '../view/load.ts'
import type { Ground } from '../sim/ground.ts'
import type { Actor, MakeActor } from './actor.ts'
import { PARTS, assembleCharacter } from './character.ts'
import { createPlainActor } from './plain.ts'

type ActorMaker = (ground: Ground) => Promise<Actor>

export async function loadActors(load: Loader, base: string, plain: boolean): Promise<ActorMaker> {
  const parts = await Promise.all(PARTS.map((p) => load.model(`hero/${p}.gltf`)))
  const character = assembleCharacter(parts.map((p) => p.scene))
  if (loadActor && !plain) {
    const make: MakeActor = await loadActor()
    return (ground) => make({ character, ground, base: `${base}local/` })
  }
  const clips = await load.model('hero/clips.glb')
  return (ground) => Promise.resolve(createPlainActor({ character, ground, base }, clips.scene, clips.animations))
}
