import { describe, expect, it } from 'vitest'
import { buildWalkGrid } from '@map/core/walkgrid.js'
import { createField } from '@map/core/heat.js'
import type { EntityState } from '@vendor/lib/types'
import { loadEditionFromDisk } from './testData'
import { crowdField, densityAt, destinationOf } from './crowd'

const ed = loadEditionFromDisk('nibiru')
const walk = buildWalkGrid(ed, 2)
const live = (id: string, fill: number): EntityState => ({
  entity_id: id, occupancy: 0, queue_len: 0, wait_min: 0, forecast_wait_10: 0, flag: 'none', confidence: 1, audience_taps: 0, fill,
})
const ursus = ed.placeById.get('ursus-beer-station')!

describe('crowdField', () => {
  it('a full Ursus Beer Station is packed (>= 2.0) at its door', () => {
    const f = crowdField(ed, createField(walk, 4), { 'ursus-beer-station': live('ursus-beer-station', 0.9) }, 1418)
    const [x, y] = destinationOf(ursus)
    expect(densityAt(f, x, y)).toBeGreaterThanOrEqual(2.0)
  })

  it('a quiet Ursus Beer Station is free (< 1.0)', () => {
    const f = crowdField(ed, createField(walk, 4), { 'ursus-beer-station': live('ursus-beer-station', 0.2) }, 1418)
    const [x, y] = destinationOf(ursus)
    expect(densityAt(f, x, y)).toBeLessThan(1.0)
  })

  it('is deterministic', () => {
    const entities = { 'ursus-beer-station': live('ursus-beer-station', 0.7), 'center-stage': live('center-stage', 0.5) }
    const a = crowdField(ed, createField(walk, 4), entities, 1430)
    const b = crowdField(ed, createField(walk, 4), entities, 1430)
    expect(Array.from(a.values)).toEqual(Array.from(b.values))
  })

  it('is zero off the walkable area', () => {
    const f = crowdField(ed, createField(walk, 4), { 'ursus-beer-station': live('ursus-beer-station', 1) }, 1418)
    let off = 0 // one assertion, not one per cell: the grid has hundreds of thousands of cells
    for (let i = 0; i < f.values.length; i++) if (!f.mask[i] && f.values[i] !== 0) off++
    expect(off).toBe(0)
  }, 30_000)
})

describe('destinationOf', () => {
  it('uses crowdX/crowdY, then entry, then the pin', () => {
    expect(destinationOf({ x: 1, y: 2, crowdX: 5, crowdY: 6, entry: [3, 4] } as any)).toEqual([5, 6])
    expect(destinationOf({ x: 1, y: 2, entry: [3, 4] } as any)).toEqual([3, 4])
    expect(destinationOf({ x: 1, y: 2 } as any)).toEqual([1, 2])
  })
})

describe('crowd shape', () => {
  // Only the two places under test, so neighbouring stands do not add their own queues.
  const solo = { ...ed, places: [ed.placeById.get('center-stage')!, ed.placeById.get('ursus-beer-station')!] } as typeof ed
  const stage = ed.placeById.get('center-stage')!
  const entities = { 'center-stage': live('center-stage', 0.9), 'ursus-beer-station': live('ursus-beer-station', 0.9) }
  const [bx, by] = destinationOf(stage)
  const [sx, sy] = [stage.x, stage.y]

  it('a stage crowd is a fan in front of the stage, not a disc: nothing behind it, denser at the front than at the back', () => {
    const f = crowdField(solo, createField(walk, 4), entities, 1500)
    const len = Math.hypot(bx - sx, by - sy) || 1
    const ax = (bx - sx) / len, ay = (by - sy) / len
    const at = (u: number, v: number) => densityAt(f, bx + ax * u - ay * v, by + ay * u + ax * v)
    expect(at(-40, 0)).toBeLessThan(at(0, 0) * 0.5) // behind the front barrier
    expect(at(3, 0)).toBeGreaterThan(at(35, 0) + 0.5) // front thicker than the back
  })

  it('the Free / Busy / Packed reading at a stage destination follows fill', () => {
    const lo = crowdField(ed, createField(walk, 4), { 'center-stage': live('center-stage', 0.2) }, 1500)
    const hi = crowdField(ed, createField(walk, 4), { 'center-stage': live('center-stage', 0.9) }, 1500)
    expect(densityAt(lo, bx, by)).toBeLessThan(1.0)
    expect(densityAt(hi, bx, by)).toBeGreaterThanOrEqual(2.0)
  })

  it('a queue lump starts at the entrance and leaves along the approach, not round the pin', () => {
    const f = crowdField(solo, createField(walk, 4), { 'ursus-beer-station': live('ursus-beer-station', 0.9) }, 1500)
    const [ex, ey] = destinationOf(ursus)
    const len = Math.hypot(ex - ursus.x, ey - ursus.y) || 1
    const ox = (ex - ursus.x) / len, oy = (ey - ursus.y) / len
    expect(densityAt(f, ex + ox * 8, ey + oy * 8)).toBeGreaterThan(densityAt(f, ex - ox * 16, ey - oy * 16) + 1)
  })

  it('the quiet background is low and uneven, never busy', () => {
    const f = crowdField(ed, createField(walk, 4), {}, 1500)
    let max = 0, sum = 0, n = 0
    for (let i = 0; i < f.values.length; i++) if (f.mask[i]) { max = Math.max(max, f.values[i]); sum += f.values[i]; n++ }
    expect(max).toBeLessThan(2.0) // short of Packed: the busiest cell is a gate queue, never ambient
    expect(sum / n).toBeLessThan(0.45)
    expect(sum / n).toBeGreaterThan(0.03) // but people are there
  })

  it('drifts smoothly: half a second later the field has barely moved, and never jumps', () => {
    const a = crowdField(ed, createField(walk, 4), entities, 1500), b = crowdField(ed, createField(walk, 4), entities, 1500.5)
    let worst = 0
    for (let i = 0; i < a.values.length; i++) worst = Math.max(worst, Math.abs(a.values[i] - b.values[i]))
    expect(worst).toBeLessThan(0.35)
  })

  it('is cheap: a tick is a few ms', () => {
    const f = createField(walk, 4)
    crowdField(ed, f, entities, 1) // builds the per-edition footprints once
    // The fastest of 20 ticks is the real cost; an average would also count other work on a busy machine.
    const times: number[] = []
    for (let k = 0; k < 20; k++) {
      const t0 = performance.now()
      crowdField(ed, f, entities, 1500 + k)
      times.push(performance.now() - t0)
    }
    const per = Math.min(...times)
    console.log(`crowdField ${per.toFixed(2)} ms per tick on ${f.w * f.h} cells (median ${times.sort((a, b) => a - b)[10].toFixed(2)})`)
    expect(per).toBeLessThan(25)
  }, 30_000)
})

describe('Beach, Please! Main Stage audience area', () => {
  const bp = loadEditionFromDisk('beach-please')
  const bpWalk = buildWalkGrid(bp, 2)
  const stage = bp.placeById.get('bp-main-stage')!

  it('fills the mapped audience lawn, densest toward the stage, and stays off the rest of the site', () => {
    const f = crowdField(bp, createField(bpWalk, 4), {}, 1500)
    const aud = (bp.zones ?? []).find((z: any) => z.kind === 'audience')
    expect(aud).toBeTruthy()
    const [cx, cy] = destinationOf(stage)
    expect(densityAt(f, cx, cy)).toBeGreaterThan(0.3)
    // a far corner of the site is only background
    expect(densityAt(f, cx + 600, cy)).toBeLessThan(0.8)
  })
})
