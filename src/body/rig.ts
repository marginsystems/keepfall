import { AnimationClip, Bone, Matrix3, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from 'three'
import type { KeyframeTrack, Object3D } from 'three'

export function bonesOf(root: Object3D): Map<string, Bone> {
  const bones = new Map<string, Bone>()
  root.traverse((node) => {
    if (node instanceof Bone && !bones.has(node.name)) bones.set(node.name, node as Bone)
  })
  return bones
}

export function bone(bones: Map<string, Bone>, name: string): Bone {
  const found = bones.get(name)
  if (!found) throw Error(`The rig has no bone ${name}`)
  return found
}

const turnOf = (node: Object3D | null): Quaternion =>
  node ? node.getWorldQuaternion(new Quaternion()) : new Quaternion()

function fitTurns(track: KeyframeTrack, from: Object3D, to: Object3D): KeyframeTrack {
  const before = turnOf(to.parent).invert().multiply(turnOf(from.parent))
  const after = turnOf(from).invert().multiply(turnOf(to))
  const values = new Float32Array(track.values.length)
  const q = new Quaternion()
  for (let i = 0; i < values.length; i += 4)
    q.fromArray(track.values, i).premultiply(before).multiply(after).normalize().toArray(values, i)
  return new QuaternionKeyframeTrack(track.name, track.times, values)
}

function fitMoves(track: KeyframeTrack, from: Object3D, to: Object3D): KeyframeTrack {
  const out = new Matrix3().setFromMatrix4(from.parent?.matrixWorld ?? from.matrixWorld)
  const back = new Matrix3().setFromMatrix4(to.parent?.matrixWorld ?? to.matrixWorld).invert()
  const ratio = to.getWorldPosition(new Vector3()).y / from.getWorldPosition(new Vector3()).y
  const values = new Float32Array(track.values.length)
  const v = new Vector3()
  for (let i = 0; i < values.length; i += 3)
    v.fromArray(track.values, i)
      .sub(from.position)
      .applyMatrix3(out)
      .multiplyScalar(ratio)
      .applyMatrix3(back)
      .add(to.position)
      .toArray(values, i)
  return new VectorKeyframeTrack(track.name, track.times, values)
}

export function fitClip(clip: AnimationClip, source: Object3D, target: Object3D): AnimationClip {
  source.updateWorldMatrix(true, true)
  target.updateWorldMatrix(true, true)
  const bones = bonesOf(target)
  const tracks: KeyframeTrack[] = []
  for (const track of clip.tracks) {
    const [name, property] = track.name.split('.')
    const from = source.getObjectByName(name)
    const to = bones.get(name)
    if (!from || !to) continue
    tracks.push(property === 'quaternion' ? fitTurns(track, from, to) : fitMoves(track, from, to))
  }
  return new AnimationClip(clip.name, clip.duration, tracks)
}

const a = new Vector3()
const b = new Vector3()
const c = new Vector3()
const dir = new Vector3()
const bend = new Vector3()
const goal = new Vector3()
const knee = new Vector3()
const from = new Vector3()
const to = new Vector3()
const q = new Quaternion()
const w = new Quaternion()
const p = new Quaternion()

function swing(joint: Object3D, was: Vector3, now: Vector3): void {
  q.setFromUnitVectors(was.normalize(), now.normalize())
  joint.getWorldQuaternion(w).premultiply(q)
  if (joint.parent) joint.parent.getWorldQuaternion(p)
  joint.quaternion.copy(p.invert().multiply(w))
  joint.updateMatrixWorld(true)
}

export function reach(
  upper: Object3D,
  lower: Object3D,
  end: Object3D,
  target: Vector3,
  pole: Vector3,
  share: number,
  keep = 0,
): void {
  if (share <= 0.001) return
  upper.getWorldPosition(a)
  lower.getWorldPosition(b)
  end.getWorldPosition(c)
  const l1 = a.distanceTo(b)
  const l2 = b.distanceTo(c)
  goal.lerpVectors(c, target, share)
  dir.subVectors(goal, a)
  const far = Math.min(Math.max(dir.length(), 0.05), (l1 + l2) * 0.999)
  dir.normalize()
  bend.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize()
  if (keep > 0) {
    from.subVectors(b, a)
    from.addScaledVector(dir, -from.dot(dir))
    bend
      .multiplyScalar(1 - keep)
      .addScaledVector(from, keep * 4)
      .normalize()
  }
  const along = (l1 * l1 + far * far - l2 * l2) / (2 * far)
  knee
    .copy(a)
    .addScaledVector(dir, along)
    .addScaledVector(bend, Math.sqrt(Math.max(0, l1 * l1 - along * along)))
  swing(upper, from.subVectors(b, a), to.subVectors(knee, a))
  lower.getWorldPosition(b)
  end.getWorldPosition(c)
  goal.copy(a).addScaledVector(dir, far)
  swing(lower, from.subVectors(c, b), to.subVectors(goal, b))
}

export function tilt(joint: Object3D, axis: Vector3, angle: number): void {
  if (Math.abs(angle) < 1e-4) return
  q.setFromAxisAngle(axis, angle)
  joint.getWorldQuaternion(w).premultiply(q)
  if (joint.parent) joint.parent.getWorldQuaternion(p)
  joint.quaternion.copy(p.invert().multiply(w))
  joint.updateMatrixWorld(true)
}
