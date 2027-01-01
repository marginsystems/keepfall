import { Box3, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import type { BufferGeometry, Material, Object3D } from 'three'
import type { Model, Prop } from '../world/scenery.ts'
import { WET } from './light.ts'
import type { Extra, Lighting } from './light.ts'
import type { Loader } from './load.ts'

interface Piece {
  geometry: BufferGeometry
  material: Material
  matrix: Matrix4
}

const NEAR: Model[] = ['barrel', 'crate']
const ROCKY: Model[] = ['cliff', 'face', 'crag', 'boulder']
const UP = new Vector3(0, 1, 0)

const ROCK: Extra = { key: 'scan', color: `diffuseColor.rgb*=vec3(1.25,1.15,1.02);${WET}` }
const LEAF = (time: { value: number }): Extra => ({
  key: 'leaf',
  uniforms: { time },
  vertexHead: 'uniform float time;',
  vertex: 'transformed.x+=sin(time*1.7+position.y*3.+position.x*2.)*.02*max(position.y+.5,0.);',
})

function piecesOf(root: Object3D, recentre: boolean): Piece[] {
  root.updateMatrixWorld(true)
  const shift = new Matrix4()
  if (recentre) {
    const box = new Box3().setFromObject(root)
    const c = box.getCenter(new Vector3())
    shift.makeTranslation(-c.x, -box.min.y, -c.z)
  }
  const out: Piece[] = []
  root.traverse((o) => {
    if (o instanceof Mesh)
      out.push({
        geometry: o.geometry as BufferGeometry,
        material: o.material as Material,
        matrix: shift.clone().multiply(o.matrixWorld),
      })
  })
  return out
}

interface Props {
  group: Group
  update(time: number): void
}

export async function loadProps(load: Loader, light: Lighting, props: Prop[], sharp: number): Promise<Props> {
  const group = new Group()
  const time = { value: 0 }
  const models = [...new Set(props.map((p) => p.model))]
  const loaded = await Promise.all(models.map((m) => load.model(`world/models/${m}.glb`)))
  const ships: Object3D[] = []
  models.forEach((model, i) => {
    const scene = loaded[i].scene
    scene.traverse((o) => {
      if (!(o instanceof Mesh) || !(o.material instanceof MeshStandardMaterial)) return
      const m = o.material
      for (const t of [m.map, m.normalMap, m.roughnessMap]) if (t) t.anisotropy = sharp
      if (m.alphaTest > 0) m.alphaToCoverage = true
      if (model === 'fort') m.color.setRGB(1.25, 1.12, 0.98)
    })
    light.applyAll(
      scene,
      NEAR.includes(model) ? 'probes' : 'open',
      ROCKY.includes(model) ? ROCK : model === 'shrub' ? LEAF(time) : undefined,
    )
    const mine = props.filter((p) => p.model === model)
    for (const part of new Set(mine.map((p) => p.part))) {
      const root = part ? scene.getObjectByName(part) : scene
      if (!root) throw Error(`${model} has no part ${part}`)
      const list = mine.filter((p) => p.part === part)
      const pieces = piecesOf(root, model === 'shrub')
      const place = (p: Prop): Matrix4 =>
        new Matrix4().compose(
          new Vector3(p.at.x, p.at.y, p.at.z),
          new Quaternion().setFromAxisAngle(UP, p.yaw),
          new Vector3().setScalar(p.scale),
        )
      if (model === 'ship' || model === 'cliff') {
        for (const p of list) {
          const holder = new Group()
          place(p).decompose(holder.position, holder.quaternion, holder.scale)
          for (const k of pieces) {
            const mesh = new Mesh(k.geometry, k.material)
            k.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale)
            mesh.castShadow = mesh.receiveShadow = model === 'cliff'
            holder.add(mesh)
          }
          group.add(holder)
          if (model === 'ship') ships.push(holder)
        }
        continue
      }
      const cells = new Map<number, Prop[]>()
      for (const p of list) {
        const c = Math.floor(p.at.z / 50) + (p.at.x < -20 ? 100 : 0)
        cells.set(c, [...(cells.get(c) ?? []), p])
      }
      for (const [c, cell] of cells)
        for (const k of pieces) {
          const mesh = new InstancedMesh(k.geometry, k.material, cell.length)
          cell.forEach((p, n) => mesh.setMatrixAt(n, place(p).multiply(k.matrix)))
          mesh.castShadow = model !== 'shrub' && c < 100
          mesh.receiveShadow = true
          mesh.computeBoundingSphere()
          group.add(mesh)
        }
    }
  })
  const rest = ships.map((s) => ({ y: s.position.y, q: s.quaternion.clone() }))
  const roll = new Quaternion()
  const keel = new Vector3(1, 0, 0)
  return {
    group,
    update(t) {
      time.value = t
      ships.forEach((s, i) => {
        s.position.y = rest[i].y + Math.sin(t * 0.7 + i * 2) * 0.25
        s.quaternion.copy(rest[i].q).multiply(roll.setFromAxisAngle(keel, Math.sin(t * 0.55 + i) * 0.025))
      })
    },
  }
}
