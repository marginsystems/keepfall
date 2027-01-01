import { Color, DoubleSide, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Vector2 } from 'three'
import type { Texture } from 'three'
import { SURFACES } from '../world/mesh.ts'
import type { Surface } from '../world/mesh.ts'
import { WET } from './light.ts'
import type { Extra, Lighting } from './light.ts'
import type { Loader } from './load.ts'

interface Look {
  tint: [number, number, number]
  bump: number
  rough?: number
  metal?: number
}

const LOOKS: Record<Exclude<Surface, 'dark'>, Look> = {
  wall: { tint: [1, 1, 1.08], bump: 1.3 },
  ashlar: { tint: [0.82, 0.82, 0.84], bump: 1.1 },
  paving: { tint: [0.92, 0.88, 0.84], bump: 1 },
  rubble: { tint: [0.95, 0.9, 0.85], bump: 1.4 },
  grit: { tint: [0.9, 0.9, 0.9], bump: 1 },
  timber: { tint: [2.1, 1.9, 1.7], bump: 1 },
  iron: { tint: [0.8, 0.8, 0.8], bump: 0.8, metal: 0.5 },
  rock: { tint: [1, 1, 1], bump: 1.2 },
  roof: { tint: [0.75, 0.9, 1.1], bump: 1 },
  cloth: { tint: [1, 1, 1], bump: 0.6 },
}

type Maps = [Texture, Texture, Texture]

export interface Surfaces {
  fixed(s: Surface): MeshStandardMaterial
  moving(s: Surface): MeshStandardMaterial
  maps(s: Surface): Maps
}

const WEATHER = `
vec2 broad=vec2(localP.x*.8+localP.z,localP.y*1.1)+localP.xz*.37;
float macro=cloud(broad*.23);
diffuseColor.rgb*=mix(vec3(.72,.71,.7),vec3(1.18,1.15,1.1),macro);
float streak=cloud(vec2((localP.x+localP.z)*1.7,localP.y*.12));
diffuseColor.rgb*=mix(.8,1.05,smoothstep(.3,.7,streak));`

const rock = (turf: Texture): Extra => ({
  key: 'rock',
  uniforms: { turf: { value: turf } },
  head: `uniform sampler2D turf;vec3 triW;vec3 triN;float green;`,
  swap: [
    [
      '#include <map_fragment>',
      `triN=normalize(localN);triW=pow(abs(triN),vec3(5.));triW/=dot(triW,vec3(1.));
      vec3 tp=worldP/${SURFACES.rock.toFixed(1)};
      vec3 tq=worldP/${(SURFACES.rock * 3.7).toFixed(1)}+.37;
      vec3 rc=texture2D(map,tp.zy).rgb*triW.x+texture2D(map,tp.xz).rgb*triW.y+texture2D(map,tp.xy).rgb*triW.z;
      vec3 rb=texture2D(map,tq.zy).rgb*triW.x+texture2D(map,tq.xz).rgb*triW.y+texture2D(map,tq.xy).rgb*triW.z;
      rc=mix(rc,rc*rb*3.6,.5);
      float strata=cloud(vec2(worldP.y*.35+worldP.x*.05,worldP.z*.04));
      rc*=mix(vec3(.7,.68,.66),vec3(1.15,1.1,1.05),strata);
      rc=mix(vec3(dot(rc,vec3(.3,.59,.11))),rc,.55)*.8;
      green=smoothstep(.6,.82,triN.y+(cloud(worldP.xz*.12)-.5)*.6)*smoothstep(-14.,-4.,worldP.y);
      vec3 grass=mix(texture2D(turf,worldP.xz/15.).rgb,texture2D(turf,worldP.zx/47.).rgb,.45);
      diffuseColor.rgb=mix(diffuseColor.rgb*rc,grass*vec3(.9,1.05,1.2),green);`,
    ],
    ['#include <roughnessmap_fragment>', 'float roughnessFactor=.93;'],
    [
      '#include <normal_fragment_maps>',
      `vec2 nx=texture2D(normalMap,tp.zy).xy*2.-1.+texture2D(normalMap,tq.zy).xy*2.-1.;
      vec2 ny=texture2D(normalMap,tp.xz).xy*2.-1.;
      vec2 nz=texture2D(normalMap,tp.xy).xy*2.-1.+texture2D(normalMap,tq.xy).xy*2.-1.;
      vec3 bent=normalize(triN+(vec3(0.,nx.y,nx.x)*triW.x+vec3(ny.x,0.,ny.y)*triW.y+vec3(nz.x,nz.y,0.)*triW.z)*(1.-green*.7));
      normal=normalize((viewMatrix*vec4(bent,0.)).xyz);`,
    ],
  ],
  color: WET,
})

const FLOOR = `
float worn=cloud(localP.xz*.35+3.);
float stain=cloud(localP.xz*1.3);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.24,.21,.18),.25)*mix(vec3(.68,.66,.64),vec3(1.2,1.16,1.1),worn)*mix(.88,1.08,stain);`

export async function loadSurfaces(load: Loader, light: Lighting, sharp: number): Promise<Surfaces> {
  const names = Object.keys(LOOKS) as (keyof typeof LOOKS)[]
  const one = async (path: string, color: boolean): Promise<Texture> => {
    const t = await load.texture(path)
    t.wrapS = t.wrapT = RepeatWrapping
    t.anisotropy = sharp
    if (color) t.colorSpace = SRGBColorSpace
    return t
  }
  const turf = one('world/surfaces/turf_color.webp', true)
  const sets = await Promise.all(
    names.map((n) =>
      Promise.all([
        one(`world/surfaces/${n}_color.webp`, true),
        one(`world/surfaces/${n}_normal.webp`, false),
        one(`world/surfaces/${n}_arm.webp`, false),
      ]),
    ),
  )
  const ROCK = rock(await turf)
  const maps = new Map<Surface, Maps>(names.map((n, i) => [n, sets[i]]))
  const made = new Map<string, MeshStandardMaterial>()
  const make = (s: Surface, fixed: boolean): MeshStandardMaterial => {
    const key = `${s}${fixed}`
    const known = made.get(key)
    if (known) return known
    const m = new MeshStandardMaterial({ roughness: 1, metalness: 0 })
    m.name = s
    m.shadowSide = DoubleSide
    let extra: Extra = { key: 'plain' }
    if (s === 'dark') m.color.setRGB(0.012, 0.01, 0.009)
    else {
      const look = LOOKS[s]
      const [map, normal, arm] = maps.get(s) as Maps
      m.map = map
      m.normalMap = normal
      m.normalScale = new Vector2(look.bump, look.bump)
      m.roughnessMap = arm
      m.roughness = look.rough ?? 1
      m.metalness = look.metal ?? 0
      m.color = new Color(...look.tint)
      if (s !== 'rock') {
        m.aoMap = arm
        m.aoMapIntensity = 0.6
      }
      if (s === 'rock') extra = ROCK
      else if (s === 'paving') extra = { key: 'floor', color: FLOOR }
      else extra = { key: fixed ? 'stone' : 'loose', color: WEATHER + (fixed ? WET : '') }
    }
    light.apply(m, fixed ? 'atlas' : 'probes', extra)
    made.set(key, m)
    return m
  }
  return {
    fixed: (s) => make(s, true),
    moving: (s) => make(s, false),
    maps: (s) => maps.get(s) as Maps,
  }
}
