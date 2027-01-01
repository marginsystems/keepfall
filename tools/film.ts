import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { advance, grab, open } from './browser.ts'

const [out = 'shots/keepfall.mp4', limit = '75', size = '1280x720', fps = '30', query = ''] = process.argv.slice(2)
const [w, h] = size.split('x').map(Number)
const every = Math.round(60 / Number(fps))
mkdirSync(dirname(out), { recursive: true })
const { page, close } = await open(`?film${query}`, w, h)
const ff = spawn(
  'ffmpeg',
  [
    '-v',
    'error',
    '-y',
    '-f',
    'image2pipe',
    '-framerate',
    fps,
    '-i',
    '-',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '20',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    out,
  ],
  { stdio: ['pipe', 'inherit', 'inherit'] },
)
try {
  let after = 0
  for (let i = 0; i < Number(limit) * Number(fps); i++) {
    const r = await advance(page, every, every)
    if (!ff.stdin.write(await grab(page, 0.92))) await once(ff.stdin, 'drain')
    if (i % (Number(fps) * 5) === 0) console.log(r.seconds.toFixed(1), r.on, r.action)
    if (r.outcome === 'escaped' && ++after > Number(fps) * 2.5) break
  }
} finally {
  ff.stdin.end()
  await once(ff, 'close')
  await close()
}
console.log('wrote', out)
