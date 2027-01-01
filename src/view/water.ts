import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  LinearFilter,
  Mesh,
  RedFormat,
  ShaderMaterial,
  UnsignedByteType,
  Vector4,
} from 'three'
import type { Matrix4, Texture, Vector3 } from 'three'
import { SEA } from '../sim/pieces.ts'
import type { PieceSpec } from '../sim/types.ts'
import { coast } from '../world/terrain.ts'
import type { Stack } from '../world/terrain.ts'
import { NOISE } from './light.ts'
import { HAZE } from './sky.ts'
import type { Sky } from './sky.ts'

const RINGS = 8
const SHORE = { x: -200, z: -160, size: 512, n: 512 }

export interface Water {
  mesh: Mesh
  update(time: number, eye: Vector3): void
  splash(x: number, z: number, strength: number): void
}

const WAVES = `
uniform float time;
const int COUNT=6;
vec4 wave(int i){
  float f=float(i);
  float a=2.6+f*1.37+sin(f*3.1)*.5;
  float len=26.*pow(.68,f);
  return vec4(cos(a),sin(a),6.2832/len,len*.012);
}
vec3 swell(vec2 p,out vec2 slope,float fade){
  vec3 o=vec3(0.);slope=vec2(0.);
  for(int i=0;i<COUNT;i++){
    vec4 w=wave(i);
    float ph=dot(w.xy,p)*w.z+time*sqrt(9.81*w.z)+float(i)*1.7;
    float a=w.w*fade;
    o.y+=a*sin(ph);o.xz+=w.xy*a*.8*cos(ph);
    slope+=w.xy*a*w.z*cos(ph);
  }
  return o;
}`

const VERTEX = `
${WAVES}
varying vec3 worldP;
void main(){
  vec4 p=modelMatrix*vec4(position,1.);
  float far=length(p.xz-cameraPosition.xz);
  vec2 s;p.xyz+=swell(p.xz,s,1.-smoothstep(120.,400.,far));
  worldP=p.xyz;
  gl_Position=projectionMatrix*viewMatrix*p;
}`

const FRAGMENT = `
${WAVES}
${HAZE}
${NOISE}
varying vec3 worldP;
uniform sampler2D reflection,shoreMap;
uniform mat4 mirror;
uniform vec3 sunLight,skyLight;
uniform vec4 shore,rings[${RINGS}];
vec2 chop(vec2 p,float t){
  vec2 g=vec2(0.);float a=.09,f=.9;
  mat2 r=mat2(.8,.6,-.6,.8);vec2 d=vec2(.9,.44);
  for(int i=0;i<5;i++){
    vec2 q=p*f+d*t*(1.2+float(i)*.4);
    float e=.15;
    float h=soft(q),hx=soft(q+vec2(e,0.)),hz=soft(q+vec2(0.,e));
    g+=vec2(hx-h,hz-h)/e*a;
    p=r*p;d=r*d;f*=2.1;a*=.82;
  }
  return g;
}
void main(){
  vec3 toEye=cameraPosition-worldP;float far=length(toEye);vec3 v=toEye/far;
  vec2 slope;vec3 o=swell(worldP.xz,slope,1.-smoothstep(150.,700.,far));
  float detail=1.-smoothstep(60.,500.,far);
  slope+=chop(worldP.xz,time)*(.35+.65*detail);
  float foam=0.;
  for(int i=0;i<${RINGS};i++){
    vec4 r=rings[i];float age=time-r.z;
    if(age<0.||age>7.||r.w<=0.)continue;
    vec2 d=worldP.xz-r.xy;float l=length(d)+1e-3;
    float front=l-age*5.-2.;
    float env=exp(-front*front/10.)*exp(-age*.6)*r.w;
    slope+=d/l*cos(front*1.8)*env*.9;
    foam+=r.w*exp(-age*.7)*(1.-smoothstep(1.,4.+age*2.5,l+(cloud(worldP.xz*.8)-.5)*5.));
  }
  vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
  vec4 m=mirror*vec4(worldP,1.);
  vec2 uv=m.xy/m.w;
  vec2 bend=n.xz*vec2(1.,1.)*.06*clamp(60./far,.25,1.5);
  vec2 q=clamp(uv+bend,.002,.998);
  vec3 refl=texture2D(reflection,q).rgb;
  float facing=clamp(dot(n,v),0.,1.);
  float fres=.02+.98*pow(1.-facing,5.);
  fres=min(fres,.9);
  float near=texture2D(shoreMap,(worldP.xz-shore.xy)/shore.z).r;
  vec3 deep=vec3(.006,.03,.045),shallow=vec3(.02,.13,.13);
  vec3 body=mix(deep,shallow,near*near*.7)*skyLight*2.2;
  body+=vec3(.01,.06,.05)*sunLight*max(o.y+.2,0.)*.25*pow(max(dot(-v,normalize(vec3(toSun.x,0.,toSun.z))),0.),3.);
  vec3 c=mix(body,refl,fres);
  vec3 h=normalize(v+toSun);
  float nh=max(dot(n,h),0.);
  float a2=mix(.012,.002,detail);
  float ggx=a2/(3.14159*pow(nh*nh*(a2-1.)+1.,2.));
  c+=sunLight*min(ggx,60.)*.25*fres*4.;
  float lace=cloud(worldP.xz*.9+time*.15)*.6+cloud(worldP.xz*3.1-time*.2)*.4;
  float lap=.5+.5*sin(near*14.-time*1.3+lace*4.);
  foam+=smoothstep(.62,1.,near+(lace-.5)*.25)*(.45+.5*lap);
  foam=smoothstep(.35,.75,foam*lace*1.6+foam*.25);
  c=mix(c,(skyLight*.5+sunLight*.22)*vec3(.95),clamp(foam,0.,1.)*.85);
  c=mix(c,hazeAt(-v),hazeShare(far,worldP.y));
  gl_FragColor=vec4(c,1.);
}`

function disc(): BufferGeometry {
  const rings = 110
  const sides = 160
  const pos: number[] = [0, 0, 0]
  const idx: number[] = []
  for (let r = 1; r <= rings; r++) {
    const d = 14 * (Math.pow(1.048, r) - 1)
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2
      pos.push(Math.cos(a) * d, 0, Math.sin(a) * d)
      const i = 1 + (r - 1) * sides + s
      const j = 1 + (r - 1) * sides + ((s + 1) % sides)
      if (r === 1) idx.push(0, j, i)
      else idx.push(i - sides, j - sides, i, j - sides, j, i)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  g.setIndex(idx)
  return g
}

function shoreMap(pieces: PieceSpec[], stacks: Stack[]): DataTexture {
  const { n, size } = SHORE
  const data = new Uint8Array(n * n)
  const boxes = pieces
    .filter((p) => !p.joint && !p.shed)
    .flatMap((p) => p.blocks.filter((b) => b.min.y < SEA).map((b) => b))
  for (let j = 0; j < n; j++) {
    const z = SHORE.z + ((j + 0.5) / n) * size
    const edge = coast(z) - 3
    for (let i = 0; i < n; i++) {
      const x = SHORE.x + ((i + 0.5) / n) * size
      let d = Math.max(0, edge - x)
      for (const b of boxes)
        d = Math.min(d, Math.hypot(Math.max(b.min.x - x, 0, x - b.max.x), Math.max(b.min.z - z, 0, z - b.max.z)))
      for (const s of stacks) d = Math.min(d, Math.max(0, Math.hypot(s.x - x, s.z - z) - s.r * 1.25))
      data[j * n + i] = Math.round(255 * Math.max(0, 1 - d / 12))
    }
  }
  const t = new DataTexture(data, n, n, RedFormat, UnsignedByteType)
  t.minFilter = t.magFilter = LinearFilter
  t.needsUpdate = true
  return t
}

export function createWater(
  sky: Sky,
  reflection: Texture,
  mirror: Matrix4,
  pieces: PieceSpec[],
  stacks: Stack[],
): Water {
  const rings = Array.from({ length: RINGS }, () => new Vector4(0, 0, -100, 0))
  let next = 0
  const uniforms = {
    time: { value: 0 },
    reflection: { value: reflection },
    mirror: { value: mirror },
    shoreMap: { value: shoreMap(pieces, stacks) },
    shore: { value: new Vector4(SHORE.x, SHORE.z, SHORE.size, 0) },
    rings: { value: rings },
    sunLight: { value: sky.sunLight },
    skyLight: { value: sky.info.skyIrradiance },
    toSun: { value: sky.toSun },
    horizonMap: { value: sky.horizon },
  }
  const mesh = new Mesh(disc(), new ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT }))
  mesh.position.y = SEA
  mesh.frustumCulled = false
  return {
    mesh,
    update(time, eye) {
      uniforms.time.value = time
      mesh.position.x = Math.round(eye.x / 4) * 4
      mesh.position.z = Math.round(eye.z / 4) * 4
    },
    splash(x, z, strength) {
      rings[next].set(x, z, uniforms.time.value, 0.6 + strength)
      next = (next + 1) % RINGS
    },
  }
}
