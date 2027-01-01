import { Data3DTexture, LinearFilter, Mesh, MeshStandardMaterial, SRGBColorSpace, Vector3, Vector4 } from 'three'
import type { IUniform, Material, Object3D, Texture, WebGLProgramParametersWithUniforms } from 'three'
import { SEA } from '../sim/pieces.ts'
import type { Grid, Triple } from '../world/grid.ts'
import type { Loader } from './load.ts'
import { HAZE } from './sky.ts'
import type { Sky } from './sky.ts'

export interface BakeInfo extends Grid {
  stamp: string
  range: number
  scale: number
  tint: Triple
  open: number
}

export type Lit = 'atlas' | 'probes' | 'open'

export interface Lighting {
  atlas: Texture | null
  info: BakeInfo | null
  uniforms: Record<string, IUniform>
  apply(material: MeshStandardMaterial, lit: Lit, extra?: Extra): void
  applyAll(root: Object3D, lit: Lit, extra?: Extra): void
}

export interface Extra {
  key: string
  head?: string
  color?: string
  swap?: [string, string][]
  vertexHead?: string
  vertex?: string
  uniforms?: Record<string, IUniform>
}

export const NOISE = `
float hash2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float soft(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x),mix(hash2(i+vec2(0,1)),hash2(i+vec2(1,1)),f.x),f.y);}
float cloud(vec2 p){return soft(p)*.55+soft(p*2.3+7.)*.3+soft(p*5.1+3.)*.15;}`

const FIELD = `
uniform highp sampler3D probeWay,probeTone;
uniform vec3 gridOrigin,gridSpacing,gridCounts,ambientTint;
uniform vec4 fieldScale;
uniform vec4 touch;
vec3 fieldAt(vec3 p,vec3 n){
  vec3 cell=(p-gridOrigin)/gridSpacing;
  vec3 uvw=(clamp(cell,vec3(0.),gridCounts-1.)+.5)/gridCounts;
  vec4 a=texture(probeWay,uvw),b=texture(probeTone,uvw);
  vec3 way=a.xyz*2.-1.;
  return max(b.a*ambientTint+b.rgb*dot(n,way),vec3(0.))*fieldScale.x;
}
float contact(vec3 p){
  vec3 d=p-touch.xyz;
  float r=length(d.xz);
  return 1.-touch.w*(1.-smoothstep(.05,.75,r))*(1.-smoothstep(.1,.8,abs(d.y)));
}`

function volume(data: ArrayBuffer, at: number, g: Grid): Data3DTexture {
  const [x, y, z] = g.counts
  const t = new Data3DTexture(new Uint8Array(data, at, x * y * z * 4), x, y, z)
  t.minFilter = t.magFilter = LinearFilter
  t.needsUpdate = true
  return t
}

interface Bake {
  info: BakeInfo
  atlas: Texture
  data: ArrayBuffer
}

async function loadBake(load: Loader, stamp: string): Promise<Bake | null> {
  try {
    const info = await load.json<BakeInfo>('world/light.json')
    if (info.stamp !== stamp) {
      console.warn('The baked light is older than the world. Run tools/bake/build.sh.')
      return null
    }
    const [atlas, data] = await Promise.all([load.texture('world/light.webp'), load.bytes('world/probes.bin')])
    const [x, y, z] = info.counts
    if (data.byteLength !== x * y * z * 8) throw Error('probes.bin has the wrong size')
    atlas.colorSpace = SRGBColorSpace
    atlas.channel = 1
    atlas.generateMipmaps = false
    atlas.minFilter = LinearFilter
    return { info, atlas, data }
  } catch (e) {
    console.warn(e)
    return null
  }
}

export async function loadLighting(load: Loader, sky: Sky, stamp: string): Promise<Lighting> {
  const bake = await loadBake(load, stamp)
  const info = bake?.info ?? null
  const uniforms: Record<string, IUniform> = {
    horizonMap: { value: sky.horizon },
    toSun: { value: sky.toSun },
    touch: { value: new Vector4(0, -100, 0, 0) },
    fieldScale: { value: new Vector4(info?.scale ?? 1, info?.open ?? 0.4, 1, 1) },
  }
  if (bake && info) {
    const half = bake.data.byteLength / 2
    Object.assign(uniforms, {
      probeWay: { value: volume(bake.data, 0, info) },
      probeTone: { value: volume(bake.data, half, info) },
      gridOrigin: { value: new Vector3(...info.origin) },
      gridSpacing: { value: new Vector3(...info.spacing) },
      gridCounts: { value: new Vector3(...info.counts) },
      ambientTint: { value: new Vector3(...info.tint) },
    })
  }
  const done = new Set<Material>()

  const apply = (m: MeshStandardMaterial, want: Lit, extra?: Extra): void => {
    if (done.has(m)) return
    done.add(m)
    const lit: Lit = info ? want : 'open'
    if (lit === 'atlas' && bake && info) {
      m.lightMap = bake.atlas
      m.lightMapIntensity = Math.PI * info.range
    }
    const gather =
      lit === 'atlas'
        ? `vec3 baked=irradiance/PI;float seen=clamp(dot(baked,vec3(.2126,.7152,.0722))/fieldScale.y,0.,1.);
           float shade=contact(worldP);
           irradiance=baked*PI*shade*fieldScale.w*mix(1.7,1.25,seen);iblIrradiance=vec3(0.);radiance*=mix(.25,1.,seen)*shade;`
        : lit === 'probes'
          ? `vec3 baked=fieldAt(worldP+worldN*.6,worldN);float seen=clamp(dot(baked,vec3(.2126,.7152,.0722))/fieldScale.y,0.,1.);
             irradiance=baked*PI*fieldScale.w*mix(1.7,1.3,seen);iblIrradiance=vec3(0.);radiance*=mix(.3,1.,seen);`
          : `iblIrradiance*=fieldScale.w;`
    m.customProgramCacheKey = () => `keepfall|${lit}|${extra?.key ?? ''}`
    m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
      Object.assign(s.uniforms, uniforms, extra?.uniforms)
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 worldP;varying vec3 localP;varying vec3 localN;\n${extra?.vertexHead ?? ''}`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\n${extra?.vertex ?? ''}\nlocalP=transformed;localN=objectNormal;`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          vec4 wp=vec4(transformed,1.);
          #ifdef USE_INSTANCING
          wp=instanceMatrix*wp;
          #endif
          worldP=(modelMatrix*wp).xyz;`,
        )
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 worldP;varying vec3 localP;varying vec3 localN;\n${HAZE}\n${NOISE}\n${lit === 'open' ? 'uniform vec4 fieldScale;' : FIELD}\n${extra?.head ?? ''}`,
        )
        .replace('#include <color_fragment>', `#include <color_fragment>\n${extra?.color ?? ''}`)
        .replace(
          '#include <lights_fragment_maps>',
          `#include <lights_fragment_maps>\nvec3 worldN=inverseTransformDirection(normal,viewMatrix);\n${gather}`,
        )
        .replace(
          '#include <fog_fragment>',
          `vec3 sight=worldP-cameraPosition;float far=length(sight);
          gl_FragColor.rgb=mix(gl_FragColor.rgb,hazeAt(sight/far),hazeShare(far,worldP.y));`,
        )
      for (const [a, b] of extra?.swap ?? []) s.fragmentShader = s.fragmentShader.replace(a, b)
    }
    m.needsUpdate = true
  }
  return {
    atlas: bake?.atlas ?? null,
    info,
    uniforms,
    apply,
    applyAll(root, lit, extra) {
      root.traverse((o) => {
        if (!(o instanceof Mesh)) return
        const list = (Array.isArray(o.material) ? o.material : [o.material]) as Material[]
        for (const m of list) if (m instanceof MeshStandardMaterial) apply(m, lit, extra)
      })
    },
  }
}

export const WET = `float wet=1.-smoothstep(${SEA.toFixed(1)}+.5,${SEA.toFixed(1)}+4.,worldP.y+cloud(worldP.xz*.7)*2.);diffuseColor.rgb*=mix(1.,.45,wet);`
