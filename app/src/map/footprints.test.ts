import { describe, expect, it } from 'vitest'
import { blockedBy, footprintsAt, type Footprints } from './footprints'

describe('blockedBy', () => {
  const stand: [number, number][] = [[10, 10], [20, 10], [20, 20], [10, 20]]
  const fp: Footprints = { polys: [{ id: 'stand', poly: stand, box: [10, 10, 20, 20] }], walls: [{ id: 'fence', a: [50, 0], b: [50, 100] }], gates: [[[50, 40], [50, 46]]] }
  it('a line through a stand is blocked; one beside it is clear', () => {
    expect(blockedBy(fp, [0, 15], [30, 15])).toBe('stand')
    expect(blockedBy(fp, [0, 21], [30, 21])).toBeNull()
  })
  it('clipping a corner counts', () => expect(blockedBy(fp, [8, 21], [12, 19])).toBe('stand'))
  it('a fence is crossed only at a gate', () => {
    expect(blockedBy(fp, [40, 10], [60, 10])).toBe('fence')
    expect(blockedBy(fp, [40, 43], [60, 43])).toBeNull()
  })
  it('you may walk out of the stand you are in', () => {
    expect(footprintsAt(fp, [15, 15])).toEqual(new Set(['stand']))
    expect(blockedBy(fp, [15, 15], [30, 15], new Set(['stand']))).toBeNull()
  })
})
