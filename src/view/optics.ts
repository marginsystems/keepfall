import {
  DepthTexture,
  HalfFloatType,
  Matrix4,
  Mesh,
  OrthographicCamera,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  UnsignedIntType,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three'
import type { Object3D, Texture } from 'three'

export interface Lens {
  focus: number
  exposure: number
  fade: number
  rush: number
  time: number
}

export interface Optics {
  renderer: WebGLRenderer
  reflection: Texture
  mirror: Matrix4
  samples: number
  size: Vector2
  resize(width: number, height: number, ratio: number): void
  draw(hidden: Object3D, lens: Lens): void
}

const VERTEX = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`

const GRADE = `
varying vec2 vUv;
uniform sampler2D frame,depth,glow;
uniform vec2 pixel,planes;
uniform float focus,exposure,fade,rush,time;
vec3 film(vec3 x){
  const mat3 i=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777);
  const mat3 o=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
  x=i*(x/.6);
  x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);
  return clamp(o*x,0.,1.);
}
float away(vec2 q){float z=texture2D(depth,q).x;return planes.x*planes.y/mix(planes.y,planes.x,z);}
void main(){
  vec2 p=vUv-.5;
  float r=dot(p,p);
  float d=away(vUv);
  float near=1.-smoothstep(focus*.15,focus*.5,d);
  float blur=near*3.;
  vec3 c=texture2D(frame,vUv).rgb;
  if(blur>.3||rush>.02){
    float w=1.;
    for(int i=0;i<8;i++){
      float f=float(i)+.5;
      vec2 off=vec2(cos(f*2.4),sin(f*2.4))*sqrt(f/8.)*blur/1080.*vec2(pixel.x/pixel.y,1.);
      off+=p*smoothstep(.05,.4,r)*rush*(f/8.-.5)*.03;
      c+=texture2D(frame,vUv+off).rgb;w+=1.;
    }
    c/=w;
  }
  c+=texture2D(glow,vUv).rgb*.06;
  c=film(c*exposure);
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(l),c,1.1);
  c*=mix(vec3(.97,1.,1.04),vec3(1.03,1.,.97),smoothstep(.1,.7,l));
  c*=1.-.38*smoothstep(.12,.62,r);
  c*=1.-fade;
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
  float n=fract(sin(dot(gl_FragCoord.xy+fract(time)*91.,vec2(12.9898,78.233)))*43758.5453);
  gl_FragColor.rgb+=(n-.5)/255.;
}`

const GLOW = `
varying vec2 vUv;uniform sampler2D frame;uniform vec2 step;uniform float cut;
void main(){
  vec3 c=vec3(0.);float w=0.;
  for(int i=-4;i<=4;i++){float k=exp(-float(i*i)/8.);vec3 s=min(texture2D(frame,vUv+step*float(i)).rgb,vec3(24.));c+=max(s-cut,0.)*k;w+=k;}
  gl_FragColor=vec4(c/w,1.);
}`

export function createOptics(
  canvas: HTMLCanvasElement,
  scene: Scene,
  camera: PerspectiveCamera,
  level: number,
): Optics {
  const renderer = new WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false, stencil: false })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.info.autoReset = false
  const gl = renderer.getContext() as WebGL2RenderingContext
  const four = [gl.RGBA16F, gl.DEPTH_COMPONENT24].every((f) =>
    Array.from((gl.getInternalformatParameter(gl.RENDERBUFFER, f, gl.SAMPLES) as Int32Array | null) ?? []).includes(4),
  )
  const samples = four ? 4 : 0
  const scale = four ? 1 : 2
  const reflection = new WebGLRenderTarget(1, 1, { samples, type: HalfFloatType })
  reflection.resolveDepthBuffer = false
  const target = new WebGLRenderTarget(1, 1, {
    samples,
    type: HalfFloatType,
    depthTexture: new DepthTexture(1, 1, UnsignedIntType),
  })
  const glowA = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false })
  const glowB = glowA.clone()

  const uniforms = {
    frame: { value: target.texture },
    depth: { value: target.depthTexture },
    glow: { value: glowB.texture },
    pixel: { value: new Vector2() },
    planes: { value: new Vector2() },
    focus: { value: 5 },
    exposure: { value: 1 },
    fade: { value: 0 },
    rush: { value: 0 },
    time: { value: 0 },
  }
  const grade = new ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: GRADE,
    depthTest: false,
    depthWrite: false,
  })
  const glowU = { frame: { value: target.texture }, step: { value: new Vector2() }, cut: { value: 0 } }
  const glow = new ShaderMaterial({
    uniforms: glowU,
    vertexShader: VERTEX,
    fragmentShader: GLOW,
    depthTest: false,
    depthWrite: false,
  })
  const quad = new Mesh<PlaneGeometry, ShaderMaterial>(new PlaneGeometry(2, 2), grade)
  quad.frustumCulled = false
  const post = new Scene()
  post.add(quad)
  const screen = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const pass = (m: ShaderMaterial, to: WebGLRenderTarget | null): void => {
    quad.material = m
    renderer.setRenderTarget(to)
    renderer.render(post, screen)
  }

  const eye = new PerspectiveCamera()
  const mirror = new Matrix4()
  const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
  const dir = new Vector3()
  const clip = [new Plane(new Vector3(0, 1, 0), -level + 0.05)]
  const size = new Vector2()

  return {
    renderer,
    reflection: reflection.texture,
    mirror,
    samples,
    size,
    resize(width, height, ratio) {
      const w = Math.max(1, Math.round(width * ratio))
      const h = Math.max(1, Math.round(height * ratio))
      size.set(w, h)
      renderer.setSize(w, h, false)
      target.setSize(w * scale, h * scale)
      reflection.setSize(w * scale, h * scale)
      glowA.setSize(Math.ceil(w / 6), Math.ceil(h / 6))
      glowB.setSize(Math.ceil(w / 6), Math.ceil(h / 6))
      uniforms.pixel.value.set(1 / w, 1 / h)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    },
    draw(hidden, lens) {
      renderer.info.reset()
      camera.updateMatrixWorld()
      eye.copy(camera, false)
      eye.position.y = 2 * level - camera.position.y
      camera.getWorldDirection(dir)
      dir.y = -dir.y
      eye.up.setFromMatrixColumn(camera.matrixWorld, 1)
      eye.up.y = -eye.up.y
      eye.lookAt(dir.add(eye.position))
      eye.updateMatrixWorld()
      mirror.multiplyMatrices(bias, eye.projectionMatrix).multiply(eye.matrixWorldInverse)

      renderer.shadowMap.needsUpdate = true
      hidden.visible = false
      renderer.clippingPlanes = clip
      try {
        renderer.setRenderTarget(reflection)
        renderer.render(scene, eye)
      } finally {
        hidden.visible = true
        renderer.clippingPlanes = []
      }
      renderer.setRenderTarget(target)
      renderer.render(scene, camera)

      glowU.frame.value = target.texture
      glowU.step.value.set(1 / glowA.width, 0)
      glowU.cut.value = 1.6
      pass(glow, glowA)
      glowU.frame.value = glowA.texture
      glowU.step.value.set(0, 1 / glowA.height)
      glowU.cut.value = 0
      pass(glow, glowB)

      uniforms.planes.value.set(camera.near, camera.far)
      uniforms.focus.value = lens.focus
      uniforms.exposure.value = lens.exposure
      uniforms.fade.value = lens.fade
      uniforms.rush.value = lens.rush
      uniforms.time.value = lens.time
      pass(grade, null)
    },
  }
}
