// How full a place is, in words, from its occupancy and capacity. The engine clamps fill at 100% for
// its maths; screens must not: 170 people where 120 fit is "over capacity", the safety story.

export function fillText(occupancy: number, capacity: number): string {
  if (!(capacity > 0)) return ''
  const occ = Math.round(occupancy)
  const pct = Math.round((occupancy / capacity) * 100)
  return occ > capacity ? `over capacity: ${occ} of ${capacity} (${pct}%)` : `${pct}% full`
}

export const isOverCapacity = (occupancy: number, capacity: number) => capacity > 0 && Math.round(occupancy) > capacity
