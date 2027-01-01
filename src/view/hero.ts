import { Mesh, MeshStandardMaterial } from 'three'
import type { Object3D } from 'three'
import type { Extra, Lighting } from './light.ts'

const DYE: Extra = {
  key: 'dye',
  color: `
  float hi=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)),lo=min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b));
  float grey=1.-smoothstep(.3,.6,(hi-lo)/max(hi,.001));
  diffuseColor.rgb*=mix(vec3(1.),vec3(.42,.62,1.05),grey);`,
}

export function dressHero(root: Object3D, light: Lighting): void {
  root.traverse((o) => {
    if (!(o instanceof Mesh) || !(o.material instanceof MeshStandardMaterial)) return
    const m = o.material
    if (m.name.includes('Hair')) m.color.setRGB(0.16, 0.09, 0.05)
    light.apply(m, 'probes', m.name === 'MI_Ranger' ? DYE : undefined)
  })
}
