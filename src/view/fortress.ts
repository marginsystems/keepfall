import {
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector3,
} from 'three'
import { blend, v3 } from '../sim/math.ts'
import type { Pose, V3 } from '../sim/math.ts'
import type { Piece } from '../sim/types.ts'
import type { Built, Part } from '../world/build.ts'
import type { Banner } from '../world/scenery.ts'
import type { Lighting } from './light.ts'
import type { Surfaces } from './surfaces.ts'

export function setPose(o: Group, pose: Pose): void {
  o.position.set(pose.p.x, pose.p.y, pose.p.z)
  o.quaternion.set(pose.q.x, pose.q.y, pose.q.z, pose.q.w)
}

function geometry(p: Part): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(p.position, 3))
  g.setAttribute('normal', new BufferAttribute(p.normal, 3))
  g.setAttribute('uv', new BufferAttribute(p.uv, 2))
  if (p.light) g.setAttribute('uv1', new BufferAttribute(p.light, 2))
  g.setIndex(new BufferAttribute(p.index, 1))
  g.computeBoundingSphere()
  return g
}

function mesh(p: Part, s: Surfaces, fixed: boolean): Mesh {
  const m = new Mesh(geometry(p), fixed ? s.fixed(p.surface) : s.moving(p.surface))
  m.castShadow = p.surface !== 'dark'
  m.receiveShadow = true
  return m
}

interface Rope {
  mesh: Mesh
  top: Vector3
  end: V3
  piece: number
}

interface Fortress {
  group: Group
  update(pieces: readonly Piece[], t: number, time: number): void
}

const UP = new Vector3(0, 1, 0)

export function createFortress(built: Built, pieces: readonly Piece[], s: Surfaces, light: Lighting): Fortress {
  const group = new Group()
  for (const p of built.fixed) {
    const m = mesh(p, s, true)
    m.matrixAutoUpdate = false
    group.add(m)
  }
  const moving = new Map<number, Group>()
  const ropes: Rope[] = []
  const cord = new CylinderGeometry(0.045, 0.045, 1, 6, 1, true)
  const hemp = new MeshStandardMaterial({ color: 0x8a7350, roughness: 1 })
  light.apply(hemp, 'probes')
  for (const [i, parts] of built.moving) {
    const g = new Group()
    for (const p of parts) g.add(mesh(p, s, false))
    setPose(g, pieces[i].pose)
    group.add(g)
    moving.set(i, g)
    const spec = pieces[i].spec
    if (spec.joint?.kind === 'swing') {
      const b = spec.blocks[0]
      for (const x of [b.min.x + 0.1, b.max.x - 0.1])
        for (const z of [b.min.z + 0.3, b.max.z - 0.3]) {
          const r = new Mesh(cord, hemp)
          r.castShadow = true
          group.add(r)
          ropes.push({
            mesh: r,
            top: new Vector3(spec.at.x + x, spec.at.y + 0.1, spec.at.z + z),
            end: v3(x, b.max.y + 0.4, z),
            piece: i,
          })
        }
    }
  }
  const time = { value: 0 }
  group.add(banners(built.scenery.banners, s, light, time))
  const a = new Vector3()
  const d = new Vector3()
  return {
    group,
    update(now, t, clock) {
      time.value = clock
      for (const [i, g] of moving) {
        const p = now[i]
        g.visible = p.phase !== 'gone'
        if (g.visible) setPose(g, blend(p.before, p.pose, t))
      }
      for (const r of ropes) {
        const g = moving.get(r.piece)
        if (!g) continue
        r.mesh.visible = g.visible
        if (!g.visible) continue
        a.set(r.end.x, r.end.y, r.end.z).applyQuaternion(g.quaternion).add(g.position)
        d.subVectors(r.top, a)
        r.mesh.scale.y = d.length()
        r.mesh.position.addVectors(a, r.top).multiplyScalar(0.5)
        r.mesh.quaternion.setFromUnitVectors(UP, d.normalize())
      }
    },
  }
}

function banners(list: Banner[], s: Surfaces, light: Lighting, time: { value: number }): Group {
  const [map, normal] = s.maps('cloth')
  const m = new MeshStandardMaterial({ map, normalMap: normal, roughness: 0.95, side: DoubleSide })
  light.apply(m, 'open', {
    key: 'banner',
    uniforms: { time },
    vertexHead: 'uniform float time;varying vec2 cloth;',
    vertex: `cloth=uv;float hang=1.-uv.y;float ph=modelMatrix[3].x*.7+modelMatrix[3].z*.3;
      transformed.z+=hang*(.12*sin(time*2.6+ph+uv.y*5.+uv.x*2.)+.05*sin(time*5.1+uv.x*7.+ph))+.04;
      transformed.x+=hang*hang*.06*sin(time*1.9+ph);`,
    head: 'varying vec2 cloth;',
    swap: [
      [
        '#include <map_fragment>',
        `vec2 b=cloth;float weave=texture2D(map,b*vec2(3.,7.)).g*4.;
        if(b.y<.12*(1.-abs(b.x-.5)*2.))discard;
        float edge=min(b.x,1.-b.x);
        float trim=step(.07,edge)*step(edge,.11);
        vec2 e=vec2(b.x-.5,(b.y-.6)*.42);
        float ring=step(abs(length(e)-.2),.025);
        float tower=step(abs(e.x),.06)*step(abs(e.y+.02),.11)+step(abs(e.x),.09)*step(abs(e.y-.1),.03)*step(.3,fract(e.x*22.));
        float gold=clamp(trim+ring+tower,0.,1.);
        diffuseColor.rgb=mix(vec3(.32,.03,.025),vec3(.75,.52,.18),gold)*clamp(weave,.6,1.3);`,
      ],
    ],
  })
  const g = new Group()
  for (const b of list) {
    const geo = new PlaneGeometry(b.w, b.h, 6, 14).translate(0, -b.h / 2, 0)
    const mesh = new Mesh(geo, m)
    mesh.position.set(b.at.x, b.at.y, b.at.z)
    mesh.rotation.y = b.yaw
    mesh.castShadow = true
    mesh.receiveShadow = true
    g.add(mesh)
  }
  return g
}
