// Copies the static pages that live outside src/ into the build: /engine, /map and /intro.
// The fan app (app/) is not deployed here, so the intro page loses its link to it.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const from = (p) => join(ROOT, p)
const to = (p) => join(ROOT, 'dist', p)

mkdirSync(to('engine'), { recursive: true })
cpSync(from('algorithms/web/engine.html'), to('engine/index.html'))

// same folder layout: map/web loads ../../data/built/<edition>.json
cpSync(from('map/web'), to('map/web'), { recursive: true, filter: (src) => !src.endsWith('/test') })
cpSync(from('map/data/built'), to('map/data/built'), { recursive: true })

const intro = readFileSync(from('app/public/intro/index.html'), 'utf8')
  .replace(/<a href="\/nibiru\/">.*?<\/a>/g, '')
  .replaceAll('/nibiru/icon-192.png', '/favicon.svg')
  .replace('type="image/png" href="/favicon.svg"', 'type="image/svg+xml" href="/favicon.svg"')
mkdirSync(to('intro'), { recursive: true })
writeFileSync(to('intro/index.html'), intro)
