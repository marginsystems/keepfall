import { readFileSync, writeFileSync } from 'node:fs'

interface GNode {
  name: string
  children?: number[]
  translation?: number[]
  rotation?: number[]
  mesh?: number
  skin?: number
}
interface Accessor {
  bufferView: number
  byteOffset?: number
  componentType: number
  count: number
  type: string
  min?: number[]
  max?: number[]
}
interface View {
  buffer: number
  byteOffset?: number
  byteLength: number
}
interface Sampler {
  input: number
  output: number
  interpolation?: string
}
interface Channel {
  sampler: number
  target: { node: number; path: string }
}
interface Animation {
  name: string
  samplers: Sampler[]
  channels: Channel[]
}
interface Gltf {
  asset: { version: string }
  scene: number
  scenes: { nodes: number[] }[]
  nodes: GNode[]
  accessors: Accessor[]
  bufferViews: View[]
  buffers: { byteLength: number }[]
  animations: Animation[]
}
interface Glb {
  json: Gltf
  bin: Buffer
}

const WANTED = [
  'Idle_Loop',
  'Walk_Loop',
  'Jog_Fwd_Loop',
  'Jump_Start',
  'Jump_Loop',
  'Jump_Land',
  'Roll',
  'ClimbUp_1m',
  'NinjaJump_Idle_Loop',
  'Crouch_Idle_Loop',
]

function read(path: string): Glb {
  const file = readFileSync(path)
  const length = file.readUInt32LE(12)
  return {
    json: JSON.parse(file.subarray(20, 20 + length).toString()) as Gltf,
    bin: file.subarray(28 + length),
  }
}

function floats(glb: Glb, index: number): Float32Array {
  const a = glb.json.accessors[index]
  const v = glb.json.bufferViews[a.bufferView]
  const width = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type] ?? 1
  const start = glb.bin.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
  return new Float32Array(glb.bin.buffer.slice(start, start + a.count * width * 4))
}

const sources = process.argv.slice(2).map(read)
const first = sources[0].json
const nodes: GNode[] = first.nodes.map(({ name, children, translation, rotation }) => ({
  name,
  children: children?.filter((c) => first.nodes[c].mesh === undefined),
  translation,
  rotation,
}))
const index = new Map(nodes.map((n, i) => [n.name, i]))
const out: Gltf = {
  asset: { version: '2.0' },
  scene: 0,
  scenes: [{ nodes: first.scenes[0].nodes }],
  nodes,
  accessors: [],
  bufferViews: [],
  buffers: [],
  animations: [],
}
const chunks: Buffer[] = []
let size = 0

function add(data: Float32Array, type: string, width: number, bounds = false): number {
  const bytes = Buffer.from(data.buffer, data.byteOffset, data.byteLength)
  chunks.push(bytes)
  out.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: bytes.length })
  size += bytes.length
  const a: Accessor = { bufferView: out.bufferViews.length - 1, componentType: 5126, count: data.length / width, type }
  if (bounds) {
    a.min = [data[0]]
    a.max = [data[data.length - 1]]
  }
  return out.accessors.push(a) - 1
}

function still(data: Float32Array, width: number): boolean {
  for (let i = width; i < data.length; i++) if (Math.abs(data[i] - data[i % width]) > 2e-3) return false
  return true
}

for (const glb of sources)
  for (const anim of glb.json.animations) {
    if (!WANTED.includes(anim.name) || out.animations.some((a) => a.name === anim.name)) continue
    const made: Animation = { name: anim.name, samplers: [], channels: [] }
    const times = new Map<number, number>()
    let pair = -1
    for (const ch of anim.channels) {
      const name = glb.json.nodes[ch.target.node].name
      const node = index.get(name)
      const turn = ch.target.path === 'rotation'
      if (node === undefined || name === 'root' || name.includes('leaf')) continue
      if (!turn && !(ch.target.path === 'translation' && name === 'pelvis')) continue
      const s = anim.samplers[ch.sampler]
      const t = floats(glb, s.input)
      const v = floats(glb, s.output)
      const width = turn ? 4 : 3
      let input: number
      let output: number
      if (still(v, width)) {
        if (pair < 0) pair = add(new Float32Array([0, t[t.length - 1]]), 'SCALAR', 1, true)
        input = pair
        output = add(
          new Float32Array([...v.subarray(0, width), ...v.subarray(0, width)]),
          turn ? 'VEC4' : 'VEC3',
          width,
        )
      } else {
        input = times.get(s.input) ?? add(t, 'SCALAR', 1, true)
        times.set(s.input, input)
        output = add(v, turn ? 'VEC4' : 'VEC3', width)
      }
      made.channels.push({ sampler: made.samplers.push({ input, output }) - 1, target: { node, path: ch.target.path } })
    }
    out.animations.push(made)
  }
const missing = WANTED.filter((w) => !out.animations.some((a) => a.name === w))
if (missing.length) throw Error(`Missing clips: ${missing.join(', ')}`)
out.buffers.push({ byteLength: size })
let text = Buffer.from(JSON.stringify(out))
text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)])
const head = Buffer.alloc(20)
head.write('glTF', 0)
head.writeUInt32LE(2, 4)
head.writeUInt32LE(28 + text.length + size, 8)
head.writeUInt32LE(text.length, 12)
head.write('JSON', 16)
const tail = Buffer.alloc(8)
tail.writeUInt32LE(size, 0)
tail.write('BIN\0', 4)
writeFileSync('public/hero/clips.glb', Buffer.concat([head, text, tail, ...chunks]))
console.log(out.animations.length, 'clips', size, 'bytes')
