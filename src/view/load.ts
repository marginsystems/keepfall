import { LoadingManager, TextureLoader } from 'three'
import type { Texture } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

export interface Loader {
  texture(path: string): Promise<Texture>
  hdr(path: string): Promise<Texture>
  model(path: string): Promise<GLTF>
  json<T>(path: string): Promise<T>
  bytes(path: string): Promise<ArrayBuffer>
}

export function createLoader(base: string, progress: (share: number) => void): Loader {
  const manager = new LoadingManager()
  let asked = 0
  let done = 0
  const track = <T>(p: Promise<T>): Promise<T> => {
    asked++
    return p.finally(() => progress(++done / asked))
  }
  const textures = new TextureLoader(manager)
  const hdrs = new HDRLoader(manager)
  const gltf = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder)
  const models = new Map<string, Promise<GLTF>>()
  const get = async (path: string): Promise<Response> => {
    const r = await fetch(base + path)
    if (!r.ok) throw Error(`${path} could not be loaded (${r.status})`)
    return r
  }
  return {
    texture: (path) => track(textures.loadAsync(base + path)),
    hdr: (path) => track(hdrs.loadAsync(base + path)),
    model(path) {
      let m = models.get(path)
      if (!m) {
        m = track(gltf.loadAsync(base + path))
        m.catch(() => models.delete(path))
        models.set(path, m)
      }
      return m
    },
    json: <T>(path: string) => track(get(path).then((r) => r.json() as Promise<T>)),
    bytes: (path) => track(get(path).then((r) => r.arrayBuffer())),
  }
}
