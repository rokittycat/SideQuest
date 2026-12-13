#!/usr/bin/env node
// Invented demo data: fans, campaigns for the 15 brands and two earlier evenings of history.
// Deterministic, so every reset and every machine shows the same numbers.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { NOT_PARTNERS } from './lib/notPartners.mjs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'))

function random(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const uuid = (rnd) => {
  const h = Array.from({ length: 32 }, () => Math.floor(rnd() * 16).toString(16))
  h[12] = '4'
  h[16] = '8'
  const s = h.join('')
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`
}

const INTERESTS = ['hip-hop', 'trap', 'edm', 'rock', 'k-pop', 'gaming', 'sports', 'art', 'rides', 'comedy']
const DAYS = ['2026-09-02', '2026-09-03']
const HOURS = [18, 19, 20, 21, 22, 23, 0, 1]
const BUSY = [0.5, 0.7, 0.9, 1.2, 1.5, 1.3, 0.9, 0.5]

// What each kind of brand runs. Titles stay under 40 characters.
const TYPES = {
  food: ['sample', 'merch', 'challenge'], shopping: ['merch', 'challenge'], entertainment: ['challenge', 'merch'],
  activities: ['challenge', 'merch'], nightlife: ['sample', 'merch'], beauty: ['merch', 'challenge'],
  coffee: ['sample', 'merch', 'challenge'], health: ['sample', 'merch'], financial: ['merch', 'challenge'],
}
// The audiences of the three campaigns the scripted night promotes (src/engine/fans.ts RUN_CAMPAIGNS); every
// other demo campaign is for anyone. KAF's coffee sample suits everyone; Enterprise is a ride with a challenge;
// Burgr Factory's merch is street-culture merch. A fan who chose no interests fits all three.
const AUDIENCE = {
  'KAF sample': [],
  'Enterprise challenge': ['gaming', 'rides', 'sports'],
  'Burgr Factory merch': ['edm', 'hip-hop', 'trap'],
}

const COPY = {
  sample: {
    reward: 'sample',
    en: (n) => ({ title: 'Free sample', body: `Stop by ${n} and try something on us.`, disclaimer: 'While stocks last.' }),
    ro: (n) => ({ title: 'Mostră gratuită', body: `Treci pe la ${n} și gustă din partea noastră.`, disclaimer: 'În limita stocului.' }),
  },
  merch: {
    reward: 'merch',
    en: (n) => ({ title: 'Merch drop', body: `${n} has festival merch for early arrivals.`, disclaimer: 'While stocks last.' }),
    ro: (n) => ({ title: 'Merch de festival', body: `${n} are merch pentru primii veniți.`, disclaimer: 'În limita stocului.' }),
  },
  challenge: {
    reward: 'fast_lane',
    en: (n) => ({ title: 'Stand challenge', body: `Take the ${n} challenge and skip a line later.`, disclaimer: 'One entry per band.' }),
    ro: (n) => ({ title: 'Provocarea standului', body: `Încearcă provocarea ${n} și sari peste o coadă.`, disclaimer: 'O intrare per brățară.' }),
  },
}

export function buildMocks() {
  const rnd = random(20260904)
  const byPublicId = new Map(read('demo-data/entities.json').map((e) => [e.public_id, e]))
  const entities = read('demo-data/settings.json').entities.map((s) => ({ ...s, id: byPublicId.get(s.public_id).id }))
  const places = entities.filter((z) => z.quest_allowed !== false).map((z) => z.id)
  const pick = (list) => list[Math.floor(rnd() * list.length)]

  const fans = Array.from({ length: 200 }, (_, i) => {
    const age_band = i % 10 === 0 ? '14-15' : i % 5 === 1 ? '16-17' : '18+'
    return {
      band_id: uuid(rnd),
      age_band,
      interests: [...new Set([pick(INTERESTS), pick(INTERESTS)])].sort(),
      language: rnd() < 0.7 ? 'ro' : 'en',
      partner_offers: age_band === '18+' && rnd() < 0.7,
      entity_id: pick(places),
    }
  })

  const campaigns = entities
    .filter((z) => z.kind === 'stand')
    .flatMap((z) => {
      const e = byPublicId.get(z.public_id)
      return TYPES[e.category].map((type) => ({
        campaign_id: uuid(rnd),
        type,
        partner_name: e.name,
        stand_id: e.id,
        interests: AUDIENCE[`${e.name} ${type}`] ?? [],
        language: 'any',
        reward: COPY[type].reward,
        cap: type === 'merch' ? 150 : 400,
        copy: { en: COPY[type].en(e.name), ro: COPY[type].ro(e.name) },
      }))
    })

  const history = campaigns.flatMap((c) => {
    const size = 30 + rnd() * 40
    return DAYS.flatMap((day) =>
      HOURS.map((hour, i) => {
        const offered = Math.round(size * BUSY[i] * (0.8 + rnd() * 0.4))
        const accepted = Math.round(offered * (0.5 + rnd() * 0.2))
        return {
          campaign_id: c.campaign_id, day, hour, offered, accepted,
          declined: Math.round((offered - accepted) * 0.7),
          completed: Math.round(accepted * (0.55 + rnd() * 0.25)),
        }
      }),
    )
  })

  const crowds = entities.flatMap((z) =>
    DAYS.flatMap((day) =>
      HOURS.map((hour, i) => ({ entity_id: z.id, day, hour, fill: Math.min(0.98, Math.round((0.25 + BUSY[i] * 0.35 + rnd() * 0.2) * 100) / 100) })),
    ),
  )
  // a stand that is not a brand (the second stage) gets no campaigns; drawn and then dropped, so every other id stays the same
  const partner = new Set(campaigns.filter((c) => !NOT_PARTNERS.has(c.partner_name)).map((c) => c.campaign_id))
  return { fans, campaigns: campaigns.filter((c) => partner.has(c.campaign_id)), history: history.filter((h) => partner.has(h.campaign_id)), crowds }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { fans, campaigns, history, crowds } = buildMocks()
  mkdirSync(join(ROOT, 'demo-data/mocks'), { recursive: true })
  const write = (name, data) => writeFileSync(join(ROOT, `demo-data/mocks/${name}.json`), JSON.stringify(data) + '\n')
  write('fans', fans)
  write('campaigns', campaigns)
  write('history', { history, crowds })
  console.log(`mocks: ${fans.length} fans, ${campaigns.length} campaigns, ${history.length} history rows`)
}
