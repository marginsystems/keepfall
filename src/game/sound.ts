export type Cue = 'crack' | 'impact' | 'splash' | 'land' | 'step' | 'grab' | 'leap' | 'win'

export interface Sound {
  on: boolean
  toggle(): boolean
  play(cue: Cue, strength?: number): void
}

interface Voice {
  type: BiquadFilterType
  from: number
  to: number
  gain: number
  attack: number
  length: number
  thump?: number
}

const VOICES: Record<Exclude<Cue, 'win'>, Voice> = {
  crack: { type: 'bandpass', from: 1400, to: 180, gain: 0.5, attack: 0.005, length: 1.4, thump: 70 },
  impact: { type: 'lowpass', from: 900, to: 60, gain: 0.9, attack: 0.01, length: 2.6, thump: 48 },
  splash: { type: 'lowpass', from: 2400, to: 300, gain: 0.35, attack: 0.04, length: 1.8 },
  land: { type: 'lowpass', from: 700, to: 120, gain: 0.35, attack: 0.005, length: 0.25, thump: 90 },
  step: { type: 'bandpass', from: 900, to: 400, gain: 0.06, attack: 0.004, length: 0.08 },
  grab: { type: 'bandpass', from: 1200, to: 500, gain: 0.25, attack: 0.005, length: 0.18, thump: 110 },
  leap: { type: 'bandpass', from: 400, to: 1100, gain: 0.08, attack: 0.08, length: 0.35 },
}

export function createSound(): Sound {
  let ctx: AudioContext | null = null
  let out: GainNode
  let noise: AudioBuffer

  const open = (): AudioContext => {
    const c = new AudioContext()
    out = c.createGain()
    out.gain.value = 0.8
    const comp = c.createDynamicsCompressor()
    out.connect(comp).connect(c.destination)
    noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate)
    const d = noise.getChannelData(0)
    let last = 0
    for (let i = 0; i < d.length; i++) {
      last = last * 0.6 + (Math.random() * 2 - 1) * 0.4
      d[i] = last * 1.8
    }
    const bed = (freq: number, gain: number, rate: number): void => {
      const src = c.createBufferSource()
      src.buffer = noise
      src.loop = true
      const f = c.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = freq
      const g = c.createGain()
      g.gain.value = gain
      const lfo = c.createOscillator()
      lfo.frequency.value = rate
      const depth = c.createGain()
      depth.gain.value = gain * 0.6
      lfo.connect(depth).connect(g.gain)
      src.connect(f).connect(g).connect(out)
      src.start(0, Math.random() * 2)
      lfo.start()
    }
    bed(500, 0.12, 0.13)
    bed(140, 0.2, 0.07)
    return c
  }

  const tone = (
    c: AudioContext,
    freq: number,
    end: number,
    gain: number,
    length: number,
    delay = 0,
    type: OscillatorType = 'sine',
  ): void => {
    const t = c.currentTime + delay
    const o = c.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    o.frequency.exponentialRampToValueAtTime(end, t + length)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, t + length)
    o.connect(g).connect(out)
    o.start(t)
    o.stop(t + length + 0.05)
  }

  const sound: Sound = {
    on: false,
    toggle() {
      ctx ??= open()
      sound.on = !sound.on
      void (sound.on ? ctx.resume() : ctx.suspend())
      return sound.on
    },
    play(cue, strength = 1) {
      if (!ctx || !sound.on || strength < 0.03) return
      if (cue === 'win') {
        ;[196, 247, 294, 392].forEach((f, i) => ctx && tone(ctx, f, f, 0.12, 2.2, i * 0.12, 'triangle'))
        return
      }
      const v = VOICES[cue]
      const k = Math.min(1.5, strength)
      const t = ctx.currentTime
      const src = ctx.createBufferSource()
      src.buffer = noise
      src.playbackRate.value = 0.85 + Math.random() * 0.3
      const f = ctx.createBiquadFilter()
      f.type = v.type
      f.frequency.setValueAtTime(v.from, t)
      f.frequency.exponentialRampToValueAtTime(v.to, t + v.length)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(v.gain * k, t + v.attack)
      g.gain.exponentialRampToValueAtTime(0.0001, t + v.length)
      src.connect(f).connect(g).connect(out)
      src.start(t, Math.random() * 0.3)
      src.stop(t + v.length + 0.05)
      if (v.thump) tone(ctx, v.thump * 1.8, v.thump * 0.6, v.gain * k * 0.8, Math.min(1.2, v.length))
    },
  }
  return sound
}
