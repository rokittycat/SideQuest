import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Place } from '@map/core/data.js'
import { THEMES } from '@map/editions/themes.js'
import { FindBar } from './FindBar'
import { position } from './usePosition'

const P = (id: string, name: string, cat: string, x: number): Place => ({ id, name, cat, x, y: 0, lon: 0, lat: 0 })
const places = [P('ursus', 'Ursus Beer Station', 'bar', 50), P('vip', 'BAR 16 · VIP', 'bar', 5), P('far', 'Far Bar', 'bar', 400), P('wc', 'Toilets', 'toilet', 30)]
const show = (onPick = vi.fn()) => {
  render(<FindBar places={places} statuses={{ ursus: 'busy', vip: 'free', far: 'free', wc: 'free' }} theme={THEMES.nibiru} onPick={onPick} routeMin={() => 3} />)
  return onPick
}

describe('FindBar', () => {
  afterEach(cleanup)

  it('lists matches with their walk, and never a VIP place', () => {
    show()
    fireEvent.change(screen.getByLabelText('Search places'), { target: { value: 'bar' } })
    const hits = screen.getAllByRole('option').map((b) => b.textContent)
    expect(hits).toEqual(['Far BarBar · Free · 3 min walk', 'Ursus Beer StationBar · Busy · 3 min walk'])
  })

  it('a chip opens the nearest place of its kind that a fan can enter', () => {
    position.setPos([0, 0])
    const onPick = show()
    fireEvent.click(screen.getByRole('button', { name: /nearest bars/i }))
    expect(onPick).toHaveBeenCalledWith(places[0])
  })

  it('says so when nothing matches', () => {
    show()
    fireEvent.change(screen.getByLabelText('Search places'), { target: { value: 'zzz' } })
    expect(screen.getByText(/No place called/)).toBeTruthy()
  })
})
