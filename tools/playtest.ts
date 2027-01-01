import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import type { Page } from 'playwright-core'
import type { Hook, Report } from '../src/game/debug.ts'
import { open } from './browser.ts'

const out = process.argv[2] ?? 'shots/play'
mkdirSync(out, { recursive: true })
const report = (page: Page): Promise<Report> => page.evaluate(() => (window.keepfall as Hook).report())
const state = (page: Page): Promise<string> => page.evaluate(() => document.body.dataset.state ?? '')
const until = (page: Page, test: string, ms = 60000): Promise<unknown> =>
  page.waitForFunction(`(() => { const r = window.keepfall.report(); return ${test} })()`, null, { timeout: ms })

const { page, errors, close } = await open('?')
try {
  const t0 = Date.now()
  assert.equal(await state(page), 'title')
  await until(page, 'r.seconds > 1.5')
  await page.screenshot({ path: `${out}/title.jpg`, type: 'jpeg' })
  console.log('title shows the autopilot running')

  await page.click('#sound')
  assert.equal(await page.getAttribute('#sound', 'aria-pressed'), 'true')
  await page.click('#sound')
  assert.equal(await page.getAttribute('#sound', 'aria-pressed'), 'false')

  await page.click('#play')
  assert.equal(await state(page), 'play')
  await page.keyboard.down('KeyW')
  await until(page, 'r.at[2] > 12')
  await page.screenshot({ path: `${out}/run.jpg`, type: 'jpeg' })
  await until(page, "r.on === 'bastion'")
  await page.keyboard.up('KeyW')
  console.log('holding W vaults, crosses the causeway and leaps the gap')

  const fps = await page.evaluate(
    () =>
      new Promise<number>((done) => {
        let n = 0
        const s = performance.now()
        const f = (): void => {
          n++
          if (performance.now() - s < 3000) requestAnimationFrame(f)
          else done((n * 1000) / (performance.now() - s))
        }
        requestAnimationFrame(f)
      }),
  )
  console.log('frames per second', fps.toFixed(1))

  await page.keyboard.down('KeyS')
  await until(page, 'window.keepfall.game.world.hero.held')
  await page.keyboard.press('Space')
  await until(page, "r.outcome === 'fallen' || r.falls > 0")
  await page.keyboard.up('KeyS')
  await until(page, "r.outcome === 'running' && r.on === 'bastion'")
  console.log('the hero stops at a deadly edge, jumps on Space, and returns to the checkpoint')

  await page.evaluate(() => (window.keepfall as Hook).game.place([0, -4.2, 194]))
  await page.keyboard.down('KeyW')
  await page.waitForFunction(() => document.body.dataset.state === 'end', null, { timeout: 20000 })
  await page.keyboard.up('KeyW')
  await page.screenshot({ path: `${out}/end.jpg`, type: 'jpeg' })
  console.log('end screen:', await page.innerText('#result'))
  await page.click('#again')
  assert.equal(await state(page), 'play')
  assert.ok((await report(page)).at[2] < 2)

  await page.setViewportSize({ width: 420, height: 860 })
  await page.waitForTimeout(800)
  await page.screenshot({ path: `${out}/narrow.jpg`, type: 'jpeg' })
  console.log('done in', ((Date.now() - t0) / 1000).toFixed(0), 's,', errors.length, 'errors')
  assert.equal(errors.length, 0)
} finally {
  await close()
}
