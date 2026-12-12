import { describe, expect, it } from 'vitest'
import { smoothPath } from './river'

describe('smoothPath', () => {
  const p: [number, number][] = [[0, 0], [10, 0], [10, 10], [20, 10]]
  it('keeps both end points exactly', () => {
    const s = smoothPath(p)
    expect(s[0]).toEqual([0, 0])
    expect(s[s.length - 1]).toEqual([20, 10])
  })
  it('adds points for paths of 3 or more', () => {
    expect(smoothPath(p).length).toBeGreaterThan(p.length)
    expect(smoothPath(p.slice(0, 3)).length).toBeGreaterThan(3)
  })
  it('leaves a 2-point path alone', () => {
    expect(smoothPath([[0, 0], [5, 5]])).toEqual([[0, 0], [5, 5]])
  })
})
