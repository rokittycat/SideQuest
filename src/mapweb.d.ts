// Types for the parts of the zero-build map modules (map/web) that src uses.
declare module '@map/core/data.js' {
  export interface Place { id: string; x: number; y: number; entry?: [number, number] }
  export interface Edition {
    focus: [number, number, number, number]
    placeById: Map<string, Place>
    site?: { perimeter: [number, number][] }
  }
  export function loadEdition(name: string): Promise<Edition>
}
declare module '@map/render2d/map2d.js' {
  import type { Edition } from '@map/core/data.js'
  export interface MapHandle {
    on(event: 'view', fn: () => void): void
    fit(box?: [number, number, number, number], pad?: number): void
    project(x: number, y: number): [number, number]
    destroy(): void
  }
  export function createMap2D(container: HTMLElement, ed: Edition, theme: object): MapHandle
}
declare module '@map/editions/themes.js' {
  export const THEMES: Record<'nibiru', Record<string, unknown> & { night: Record<string, unknown> }>
}
declare module '@map/core/walkgrid.js' {
  export interface WalkGrid { w: number }
  export function buildWalkGrid(ed: unknown, cell?: number): WalkGrid
}
declare module '@map/core/astar.js' {
  import type { WalkGrid } from '@map/core/walkgrid.js'
  export function astar(g: WalkGrid, from: [number, number], to: [number, number]): [number, number][] | null
}
