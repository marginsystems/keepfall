import {
  Color,
  DodecahedronGeometry,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Object3D,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
} from 'three'
import type { Material } from 'three'
import { GRAVITY } from '../sim/math.ts'
import type { V3 } from '../sim/math.ts'
import { SEA } from '../sim/pieces.ts'
import { NOISE } from './light.ts'
import type { Sky } from './sky.ts'

interface Puff {
  p: Vector3
  v: Vector3
  size: number
  grow: number
  age: number
  life: number
  alpha: number
  seed: number
  white: number
  drag: number
  lift: number
}
interface Chip {
  p: Vector3
  v: Vector3
  r: Vector3
  w: Vector3
  size: number
  age: number
}

export interface Burst {
  count: number
  spread: V3
  speed: number
  size: number
  life: number
  alpha?: number
  push?: V3
  white?: boolean
}

export interface Effects {
  group: Group
  dust(at: V3, b: Burst): void
  chips(at: V3, count: number, spread: V3, speed: number, size?: number): void
  update(dt: number): void
  clear(): void
}

const PUFFS = 420
const CHIPS = 260
const rnd = (a = -1, b = 1): number => a + Math.random() * (b - a)

export function createEffects(sky: Sky, stone: Material): Effects {
  const group = new Group()
  const quad = new PlaneGeometry(1, 1)
  const look = new InstancedBufferAttribute(new Float32Array(PUFFS * 4), 4).setUsage(DynamicDrawUsage)
  quad.setAttribute('look', look)
  const smoke = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      sunLight: { value: sky.sunLight },
      skyLight: { value: new Color(...sky.info.skyIrradiance) },
      toSun: { value: sky.toSun },
    },
    vertexShader: `
      attribute vec4 look;varying vec2 vUv;varying vec4 vLook;varying vec3 sunV;varying vec2 vOff;
      uniform vec3 toSun;
      void main(){
        vLook=look;
        vec4 c=viewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
        float s=length(instanceMatrix[0].xyz);
        float a=look.y*6.28;mat2 r=mat2(cos(a),sin(a),-sin(a),cos(a));
        c.xy+=position.xy*s;
        vUv=r*(uv-.5)+.5;
        sunV=(viewMatrix*vec4(toSun,0.)).xyz;
        gl_Position=projectionMatrix*c;
        vLook.x*=smoothstep(2.,9.,-c.z);
        vOff=position.xy;
      }`,
    fragmentShader: `
      ${NOISE}
      varying vec2 vUv;varying vec4 vLook;varying vec3 sunV;varying vec2 vOff;
      uniform vec3 sunLight,skyLight;
      void main(){
        float r=length(vOff)*2.;
        float n=cloud(vUv*3.5+vLook.y*40.+vLook.z*.4);
        float a=smoothstep(1.,.15,r+(n-.5)*.9)*vLook.x;
        if(a<.004)discard;
        vec3 nn=normalize(vec3(vOff*1.6,.6));
        float lit=clamp(dot(nn,sunV)*.5+.5,0.,1.);
        vec3 tint=mix(vec3(.62,.54,.45),vec3(.95),vLook.w);
        vec3 c=tint*(skyLight*.42+sunLight*.2*lit*(.7+.6*n));
        gl_FragColor=vec4(c,a);
      }`,
  })
  const puffs = new InstancedMesh(quad, smoke, PUFFS)
  puffs.frustumCulled = false
  puffs.count = 0
  puffs.renderOrder = 5
  puffs.instanceMatrix.setUsage(DynamicDrawUsage)
  const rock = new DodecahedronGeometry(1, 0)
  const chips = new InstancedMesh(rock, stone, CHIPS)
  chips.frustumCulled = false
  chips.count = 0
  chips.castShadow = true
  chips.instanceMatrix.setUsage(DynamicDrawUsage)
  group.add(puffs, chips)

  const live: Puff[] = []
  const bits: Chip[] = []
  const m = new Matrix4()
  const o = new Object3D()

  return {
    group,
    dust(at, b) {
      for (let i = 0; i < b.count; i++) {
        if (live.length >= PUFFS) live.shift()
        const v = new Vector3(rnd(), rnd(-0.3, 1), rnd()).normalize().multiplyScalar(b.speed * rnd(0.3, 1))
        if (b.push) v.add(new Vector3(b.push.x, b.push.y, b.push.z).multiplyScalar(rnd(0.6, 1.3)))
        live.push({
          p: new Vector3(at.x + rnd() * b.spread.x, at.y + rnd() * b.spread.y, at.z + rnd() * b.spread.z),
          v,
          size: b.size * rnd(0.6, 1.3),
          grow: rnd(1.2, 2.4),
          age: 0,
          life: b.life * rnd(0.7, 1.3),
          alpha: (b.alpha ?? 0.5) * rnd(0.7, 1.2),
          seed: Math.random(),
          white: b.white ? 1 : 0,
          drag: b.white ? 0.8 : 1.8,
          lift: b.white ? -7 : 0.25,
        })
      }
    },
    chips(at, count, spread, speed, size = 0.15) {
      for (let i = 0; i < count; i++) {
        if (bits.length >= CHIPS) bits.shift()
        bits.push({
          p: new Vector3(at.x + rnd() * spread.x, at.y + rnd() * spread.y, at.z + rnd() * spread.z),
          v: new Vector3(rnd(), rnd(-0.2, 1), rnd()).multiplyScalar(speed),
          r: new Vector3(rnd(0, 6), rnd(0, 6), rnd(0, 6)),
          w: new Vector3(rnd(-8, 8), rnd(-8, 8), rnd(-8, 8)),
          size: size * rnd(0.4, 1.6),
          age: 0,
        })
      }
    },
    update(dt) {
      let n = 0
      for (let i = live.length - 1; i >= 0; i--) {
        const p = live[i]
        p.age += dt
        if (p.age >= p.life) {
          live.splice(i, 1)
          continue
        }
        p.v.multiplyScalar(Math.exp(-p.drag * dt))
        p.v.y += p.lift * dt
        p.p.addScaledVector(p.v, dt)
      }
      for (const p of live) {
        const u = p.age / p.life
        const s = p.size * (1 + p.grow * Math.sqrt(u))
        m.makeScale(s, s, s).setPosition(p.p)
        puffs.setMatrixAt(n, m)
        look.setXYZW(n, p.alpha * Math.min(1, u * 8) * (1 - u) ** 1.5, p.seed, u, p.white)
        n++
      }
      puffs.count = n
      puffs.instanceMatrix.needsUpdate = true
      look.needsUpdate = true
      for (let i = bits.length - 1; i >= 0; i--) {
        const c = bits[i]
        c.age += dt
        c.v.y -= GRAVITY * dt
        c.p.addScaledVector(c.v, dt)
        c.r.addScaledVector(c.w, dt)
        if (c.p.y < SEA - 1 || c.age > 6) bits.splice(i, 1)
      }
      bits.forEach((c, i) => {
        o.position.copy(c.p)
        o.rotation.set(c.r.x, c.r.y, c.r.z)
        o.scale.set(c.size, c.size * 0.7, c.size * 1.2)
        o.updateMatrix()
        chips.setMatrixAt(i, o.matrix)
      })
      chips.count = bits.length
      chips.instanceMatrix.needsUpdate = true
    },
    clear() {
      live.length = 0
      bits.length = 0
      puffs.count = chips.count = 0
    },
  }
}
