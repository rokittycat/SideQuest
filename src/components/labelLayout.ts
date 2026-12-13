// Map labels that stay inside the frame and do not sit on each other. Each label has a preferred side;
// it moves to another side when it would be cut at the edge or would cover a label already placed
// (higher priority first), and as a last resort it drops its second line. Pure, so Node can test it.

export type Side = 'above' | 'below' | 'left' | 'right'
export interface LabelIn {
  id: string
  x: number
  y: number
  r: number // dot radius
  side: Side
  title: string
  metric: string
  priority: number // higher is placed first and keeps its place
}
export interface LabelOut {
  x: number
  y: number
  anchor: 'start' | 'middle' | 'end'
  showMetric: boolean
}
type Box = { x0: number; y0: number; x1: number; y1: number }
type View = { x: number; y: number; width: number; height: number }

const PAD = 3
const TITLE_W = 6.4 // per character, 11px bold
const METRIC_W = 5.4 // per character, 9.5px

function at(l: LabelIn, side: Side): { x: number; y: number; anchor: LabelOut['anchor'] } {
  if (side === 'above') return { x: l.x, y: l.y - l.r - 14, anchor: 'middle' }
  if (side === 'left') return { x: l.x - l.r - 4, y: l.y - 1, anchor: 'end' }
  if (side === 'right') return { x: l.x + l.r + 4, y: l.y - 1, anchor: 'start' }
  return { x: l.x, y: l.y + l.r + 12, anchor: 'middle' }
}

function boxOf(l: LabelIn, p: { x: number; y: number; anchor: LabelOut['anchor'] }, metric: boolean): Box {
  const w = Math.max(l.title.length * TITLE_W, metric ? l.metric.length * METRIC_W : 0)
  const x0 = p.anchor === 'start' ? p.x : p.anchor === 'end' ? p.x - w : p.x - w / 2
  return { x0, y0: p.y - 10, x1: x0 + w, y1: p.y + (metric ? 13 : 3) }
}

const hit = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1
const inside = (b: Box, v: View) => b.x0 >= v.x + PAD && b.x1 <= v.x + v.width - PAD && b.y0 >= v.y + PAD && b.y1 <= v.y + v.height - PAD
const FLIP: Record<Side, Side> = { left: 'right', right: 'left', above: 'below', below: 'above' }

export function layoutLabels(labels: LabelIn[], view: View): Record<string, LabelOut> {
  const out: Record<string, LabelOut> = {}
  const placed: Box[] = []
  for (const l of [...labels].sort((a, b) => b.priority - a.priority)) {
    const sides: Side[] = [l.side, FLIP[l.side], ...(['above', 'below', 'right', 'left'] as Side[]).filter((s) => s !== l.side && s !== FLIP[l.side])]
    const tries = [...sides.map((s) => [s, true] as const), ...sides.map((s) => [s, false] as const)]
    let choice: { p: ReturnType<typeof at>; metric: boolean; box: Box } | null = null
    for (const [side, metric] of tries) {
      const p = at(l, side)
      const box = boxOf(l, p, metric)
      if (inside(box, view) && !placed.some((b) => hit(b, box))) {
        choice = { p, metric, box }
        break
      }
    }
    if (!choice) {
      // nothing is clear: the side that fits the frame, without its second line
      const side = sides.find((s) => inside(boxOf(l, at(l, s), false), view)) ?? l.side
      const p = at(l, side)
      choice = { p, metric: false, box: boxOf(l, p, false) }
    }
    placed.push(choice.box)
    out[l.id] = { ...choice.p, showMetric: choice.metric }
  }
  return out
}
