import { existsSync, readdirSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { homedir } from 'node:os'
import { extname, join, normalize } from 'node:path'
import { chromium } from 'playwright-core'
import type { Page } from 'playwright-core'
import type { Hook, Report } from '../src/game/debug.ts'

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.gltf': 'model/gltf+json',
  '.glb': 'model/gltf-binary',
}

interface Opened {
  page: Page
  errors: string[]
  close: () => Promise<void>
}

function localChrome(): string | undefined {
  if (process.env.CHROME) return process.env.CHROME
  const base = join(homedir(), 'Library/Caches/ms-playwright')
  if (!existsSync(base)) return undefined
  for (const d of readdirSync(base)
    .filter((n) => n.startsWith('chromium_headless_shell'))
    .sort()
    .reverse()) {
    const f = join(base, d, 'chrome-headless-shell-mac-arm64/chrome-headless-shell')
    if (existsSync(f)) return f
  }
  return undefined
}

export async function open(query: string, width = 1280, height = 720, root = 'dist'): Promise<Opened> {
  const server = createServer((req, res) => {
    let path: string
    try {
      path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname))
    } catch {
      res.statusCode = 400
      res.end()
      return
    }
    const file = join(root, path.endsWith('/') || path.endsWith('\\') ? `${path}index.html` : path)
    readFile(file).then(
      (body) => {
        res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream')
        res.end(body)
      },
      () => {
        res.statusCode = 404
        res.end()
      },
    )
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  const windows = process.platform === 'win32'
  const soft = process.env.MERGESTORM_BOX === '1' && !windows
  const browser = await chromium
    .launch({
      headless: !windows,
      channel: windows ? 'chrome' : undefined,
      executablePath: windows ? undefined : localChrome(),
      args: [
        '--mute-audio',
        '--disable-dev-shm-usage',
        ...(process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu'] : []),
        ...(soft ? ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] : []),
      ],
    })
    .catch((e: unknown) => {
      server.close()
      throw e
    })
  const close = async (): Promise<void> => {
    await browser.close()
    server.close()
  }
  try {
    const page = await browser.newPage({ viewport: { width, height } })
    const errors: string[] = []
    page.on('console', (m) => {
      if (m.type() !== 'error' && m.type() !== 'warning') return
      errors.push(m.text())
      if (errors.length < 12) console.log('page:', m.text().slice(0, 1500))
    })
    page.on('pageerror', (e) => {
      errors.push(String(e))
      console.log('page error:', String(e))
    })
    page.on('response', (r) => {
      if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname)
    })
    await page.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/${query}`)
    await page.waitForFunction(
      () => window.keepfall || document.querySelector('#status')?.textContent?.includes('could not'),
      null,
      {
        timeout: 240000,
      },
    )
    if (!(await page.evaluate(() => !!window.keepfall))) throw Error(await page.innerText('#status'))
    return { page, errors, close }
  } catch (e) {
    await close()
    throw e
  }
}

export function call<T>(page: Page, body: string): Promise<T> {
  return page.evaluate<T>(`((k) => { ${body} })(window.keepfall)`)
}

export const advance = (page: Page, ticks: number, every = 2): Promise<Report> =>
  page.evaluate(([n, e]) => (window.keepfall as Hook).advance(n, e, false), [ticks, every])

export async function snap(page: Page, path: string, quality = 0.9): Promise<void> {
  await writeFile(path, await grab(page, quality))
}

export async function grab(page: Page, quality = 0.9): Promise<Buffer> {
  const url = await page.evaluate((q) => (window.keepfall as Hook).shot(q), quality)
  return Buffer.from(url.split(',')[1], 'base64')
}
