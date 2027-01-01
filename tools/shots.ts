import { mkdirSync } from 'node:fs'
import { advance, call, open, snap } from './browser.ts'

const [list = '1,8,15,25,32,40,48', out = 'shots', query = ''] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const { page, errors, close } = await open(`?film${query}`)
try {
  let now = 0
  for (const item of list.split(',')) {
    if (item.includes(':')) {
      const [eye, at] = item.split(':').map((s) => `[${s.split('/').join(',')}]`)
      await call(page, `k.view(${eye}, ${at})`)
      await snap(page, `${out}/view-${item.replace(/[^0-9a-z-]+/gi, '_')}.jpg`)
      await call(page, 'k.view(null)')
      continue
    }
    const target = Math.round(Number(item) * 60)
    await advance(page, Math.max(1, target - now), 4)
    now = target
    await snap(page, `${out}/t${item.padStart(4, '0')}.jpg`)
    console.log(item, JSON.stringify(await call(page, 'return k.report()')))
  }
  console.log(errors.length, 'errors')
} finally {
  await close()
}
