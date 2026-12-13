import { describe, expect, it } from 'vitest'
import type { Place } from '@map/core/data.js'
import type { Status } from './status'
import { CHIPS, fanCanEnter, nearestFor, searchPlaces } from './find'

const P = (id: string, name: string, cat: string, x = 0, y = 0, extra: Partial<Place> = {}): Place =>
  ({ id, name, cat, x, y, lon: 0, lat: 0, ...extra })

describe('fanCanEnter', () => {
  it('keeps VIP, backstage and staff places out', () => {
    expect(fanCanEnter(P('nib-bar-16-vip', 'BAR 16 · VIP', 'bar'))).toBe(false)
    expect(fanCanEnter(P('nib-ultra-vip', 'VIP Zone', 'vip'))).toBe(false)
    expect(fanCanEnter(P('nib-backstage-01', 'Backstage 01', 'staff'))).toBe(false)
    expect(fanCanEnter(P('x', 'Crew bar', 'staff'))).toBe(false)
  })
  it('lets ordinary places through, even ones whose name merely contains the letters', () => {
    expect(fanCanEnter(P('ursus', 'Ursus Beer Station', 'bar'))).toBe(true)
    expect(fanCanEnter(P('vipera', 'Vipera Grill', 'food'))).toBe(true)
  })
})

describe('searchPlaces', () => {
  const places = [
    P('a', 'Ursus Beer Station', 'bar'), P('b', 'Burgr Factory', 'food'), P('c', 'Cafeneaua Ștefan', 'coffee'),
    P('d', 'BAR 16 · VIP', 'bar'), P('e', 'Stand 7', 'food', 0, 0, { brand: 'Ursus' }),
    P('f', 'Toilets', 'toilet'), P('g', 'Toilets', 'toilet', 5, 5), P('h', 'Toilets', 'toilet', 400, 0),
  ]
  it('matches the start of a name first, ignoring case and diacritics', () => {
    expect(searchPlaces(places, 'burg').map((p) => p.id)).toEqual(['b'])
    expect(searchPlaces(places, 'stefan').map((p) => p.id)).toEqual(['c'])
  })
  it('matches brands', () => {
    expect(searchPlaces(places, 'ursus').map((p) => p.id)).toEqual(['a', 'e'])
  })
  it('matches category labels', () => {
    expect(searchPlaces(places, 'coffee').map((p) => p.id)).toEqual(['c'])
  })
  it('never lists places a fan cannot enter', () => {
    expect(searchPlaces(places, 'bar 16')).toEqual([])
  })
  it('lists one entry for the same name in the same spot', () => {
    expect(searchPlaces(places, 'toilet').map((p) => p.id)).toEqual(['f', 'h'])
  })
  it('is empty for an empty query', () => {
    expect(searchPlaces(places, '  ')).toEqual([])
  })
  it('lists the place itself before the services named after it', () => {
    const stage = [P('cup', 'Cup return · NIBIRU Central Stage', 'service'), P('aid', 'First aid · NIBIRU Central Stage', 'medical'),
      P('cs', 'NIBIRU Central Stage', 'stage', 100, 0)]
    expect(searchPlaces(stage, 'central')[0].id).toBe('cs')
    expect(searchPlaces(stage, 'nibiru')[0].id).toBe('cs')
  })
  it('matches the start of any word, and other names', () => {
    const ps = [P('f', 'The Fool', 'stage', 0, 0, { aka: ['Comedy tent'] }), P('x', 'Toolbox', 'service')]
    expect(searchPlaces(ps, 'fool').map((p) => p.id)).toEqual(['f'])
    expect(searchPlaces(ps, 'comedy').map((p) => p.id)).toEqual(['f'])
  })
})

describe('nearestFor', () => {
  const bars = CHIPS.find((c) => c.id === 'bars')!
  const aid = CHIPS.find((c) => c.id === 'aid')!
  const walk = (p: Place) => Math.hypot(p.x, p.y) / 60
  const places = [
    P('near', 'Near bar', 'bar', 60, 0), P('mid', 'Mid bar', 'bar', 240, 0), P('far', 'Far bar', 'bar', 600, 0),
    P('vip', 'BAR 16 · VIP', 'bar', 10, 0), P('food', 'Food', 'food', 5, 0),
    P('med', 'First aid', 'medical', 900, 0),
  ]
  it('picks the nearest one that is free or busy, never a packed one or one a fan cannot enter', () => {
    const st: Record<string, Status> = { near: 'packed', mid: 'busy', far: 'free', vip: 'free', food: 'free' }
    expect(nearestFor(bars, places, st, walk)?.id).toBe('mid')
  })
  it('prefers a free one when a busy one is barely closer', () => {
    const st: Record<string, Status> = { near: 'busy', mid: 'free', far: 'free' }
    expect(nearestFor(bars, places, st, walk)?.id).toBe('mid')
  })
  it('falls back to the nearest when every one is packed', () => {
    const st: Record<string, Status> = { near: 'packed', mid: 'packed', far: 'packed' }
    expect(nearestFor(bars, places, st, walk)?.id).toBe('near')
  })
  it('sends you to the nearest first aid whatever the crowd', () => {
    expect(nearestFor(aid, places, { med: 'packed' }, walk)?.id).toBe('med')
  })
  it('is null when the edition has none', () => {
    expect(nearestFor(CHIPS.find((c) => c.id === 'toilets')!, places, {}, walk)).toBeNull()
  })
})
