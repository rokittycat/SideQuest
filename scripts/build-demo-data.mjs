#!/usr/bin/env node
// Copies the demo selection out of the raw extraction (nibiru-data/, never edited) into demo-data/.
// The selection itself is demo-data/settings.json: the 11 game places and the 15 brands, listed by public_id.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'))
const write = (p, data) => writeFileSync(join(ROOT, p), JSON.stringify(data, null, 1) + '\n')

const ids = new Set(read('demo-data/settings.json').entities.map((z) => z.public_id))
write('demo-data/entities.json', read('nibiru-data/entities.json').filter((e) => ids.has(e.public_id)))
write('demo-data/events.json', read('nibiru-data/events.json').filter((e) => /^2026-09-0[45]/.test(e.start)))
write('demo-data/locations.json', read('nibiru-data/locations.json'))
