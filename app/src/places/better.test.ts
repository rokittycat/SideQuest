import { describe, expect, it } from 'vitest'
import type { Place } from '@map/core/data.js'
import type { Status } from '../map/status'
import { betterOption } from './better'

const P = (id: string, cat: string): Place => ({ id, name: id, cat, x: 0, y: 0, lon: 0, lat: 0 })
const target = P('t', 'bar')
const walk: Record<string, number> = { t: 0, a: 2, b: 1, c: 1, food: 1, stage: 1, packed: 1, unknown: 1 }
const wait: Record<string, number> = { t: 14, a: 6, b: 9, c: 1, food: 0, stage: 0, packed: 0, unknown: 0 }
const run = (places: Place[], status: Record<string, Status>) =>
  betterOption(target, places, status, (id) => wait[id], (p) => walk[p.id])

describe('betterOption', () => {
  it('is null when the target is free', () => {
    expect(run([target, P('c', 'bar')], { t: 'free', c: 'free' })).toBeNull()
  })

  it('only offers the same category', () => {
    const r = run([target, P('food', 'food'), P('a', 'bar')], { t: 'packed', food: 'free', a: 'free' })
    expect(r?.place.id).toBe('a')
  })

  it('never offers a stage, a packed or unknown place, or the target', () => {
    const places = [target, { ...P('stage', 'stage') }, P('packed', 'bar'), P('unknown', 'bar')]
    expect(run(places, { t: 'packed', stage: 'free', packed: 'packed', unknown: 'unknown' })).toBeNull()
    const stageTarget = { ...P('t', 'stage') }
    expect(betterOption(stageTarget, [stageTarget, P('stage', 'stage')], { t: 'packed', stage: 'free' }, () => 0, () => 1)).toBeNull()
  })

  it('ranks by walk + 1.10 x wait', () => {
    const r = run([target, P('a', 'bar'), P('b', 'bar')], { t: 'packed', a: 'busy', b: 'busy' })
    expect(r?.place.id).toBe('a')
    expect(r?.score).toBeCloseTo(2 + 1.1 * 6, 5)
  })

  it('never offers a place a general-admission fan cannot enter (VIP bar, backstage)', () => {
    const vip = { ...P('c', 'bar'), id: 'nib-bar-16-vip', name: 'BAR 16 · VIP' }
    const back = { ...P('b', 'bar'), id: 'nib-backstage-01', name: 'Backstage 01' }
    const w = (p: Place) => (p.id === 't' ? 0 : 1)
    expect(betterOption(target, [target, vip, back], { t: 'packed', [vip.id]: 'free', [back.id]: 'free' }, (id) => (id === 't' ? 14 : 0), w)).toBeNull()
  })

  it('must beat the target by at least 2 minutes', () => {
    // target: 0 walk + 1.1 x 3 = 3.3; option: 1 walk + 1.1 x 1 = 2.1 → only 1.2 better
    const near = betterOption(target, [target, P('c', 'bar')], { t: 'busy', c: 'free' }, (id) => (id === 't' ? 3 : 1), (p) => walk[p.id])
    expect(near).toBeNull()
  })
})

describe('placeholder names', () => {
  it('never suggests a place called like "BAR 11"; real names still count', async () => {
    const { hasRealName } = await import('./better')
    for (const n of ['BAR 11', 'Bar 09', 'bar-15', 'Food 3', 'Toilets 2', '']) expect(hasRealName({ name: n })).toBe(false)
    for (const n of ['Ursus Beer Station', 'Top-up 08', 'Bar Roșu', 'BT']) expect(hasRealName({ name: n })).toBe(true)
    const generic = { ...P('c', 'bar'), name: 'BAR 11' }
    expect(run([target, generic], { t: 'packed', c: 'free' })).toBeNull()
    expect(run([target, generic, P('a', 'bar')], { t: 'packed', c: 'free', a: 'free' })?.place.id).toBe('a')
  })
})
