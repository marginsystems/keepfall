import { Bone, Group, Mesh, Skeleton, SkinnedMesh } from 'three'
import type { Object3D } from 'three'

export const PARTS = ['man', 'hair', 'ranger', 'armour'] as const
const WORN = /^(Hair_SimpleParted|Ranger_(Arms|Body|Belt)|Warden_(Legs|Feet|Bracers)|Field_(Boots|Knees|Cuffs))(_\d+)?$/

export function assembleCharacter(parts: Object3D[]): Group {
  const [body, ...worn] = parts
  const scene = new Group()
  scene.name = 'Scene'
  scene.scale.setScalar(1.05)
  scene.add(body)
  for (const source of worn) {
    const found: SkinnedMesh[] = []
    source.traverse((node) => {
      if (node instanceof SkinnedMesh && WORN.test(node.name)) found.push(node as SkinnedMesh)
    })
    for (const mesh of found) {
      const bones = mesh.skeleton.bones.map((bone) => {
        const match = body.getObjectByName(bone.name)
        if (!(match instanceof Bone)) throw Error(`The body has no bone ${bone.name}`)
        return match
      })
      mesh.bind(new Skeleton(bones, mesh.skeleton.boneInverses), mesh.bindMatrix)
      scene.add(mesh)
    }
  }
  scene.traverse((node) => {
    if (!(node instanceof Mesh)) return
    node.castShadow = true
    node.receiveShadow = true
    node.frustumCulled = false
  })
  const root = new Group()
  root.name = 'MotionRoot'
  root.add(scene)
  return root
}
