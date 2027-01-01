import { cpSync, createReadStream, existsSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'

const ID = 'virtual:local-actor'
const entry = resolve('private/adapter.ts')
const data = resolve('private/data')

function localActor(): Plugin {
  const present = existsSync(entry) && existsSync(data) && !process.env.KEEPFALL_PLAIN
  return {
    name: 'local-actor',
    resolveId: (id) => (id === ID ? `\0${ID}` : undefined),
    load: (id) =>
      id === `\0${ID}`
        ? present
          ? `export const loadActor = () => import(${JSON.stringify(entry)}).then((m) => m.makeActor)`
          : 'export const loadActor = null'
        : undefined,
    configureServer(server) {
      if (!present) return
      server.middlewares.use('/local', (req, res, next) => {
        const file = join(data, (req.url ?? '').split('?')[0])
        if (!file.startsWith(data + sep) || !existsSync(file)) return next()
        createReadStream(file).pipe(res)
      })
    },
    writeBundle(options) {
      if (present) cpSync(data, join(options.dir ?? 'dist', 'local'), { recursive: true })
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [localActor()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
})
