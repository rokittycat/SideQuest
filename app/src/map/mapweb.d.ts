// Types for David's zero-build map modules in map/web (plain JS), as the app uses them.
declare module '@map/core/data.js' {
  export type XY = [number, number]
  export interface Place {
    id: string; name: string; cat: string; x: number; y: number; lon: number; lat: number
    building?: string; src?: string; err_m?: number; aka?: string[]; brand?: string
    crowdX?: number; crowdY?: number; entry?: XY; face?: string; desc?: string; note?: string
    /** An OSM fence gate drawn as the entrance with this id: never shown on its own. */
    same_as?: string
    /** Position inferred (no surveyed or published point). */
    inferred?: boolean
    /** Key on the official map's legend, when the place is on it. */
    legend?: { key: string; [k: string]: unknown }
  }
  export interface Edition {
    edition: 'nibiru' | 'beach-please'
    bounds: [number, number, number, number]
    walkBounds?: [number, number, number, number]
    focus: [number, number, number, number]
    places: Place[]
    placeById: Map<string, Place>
    buildings: any[]; ground: any[]; zones?: any[]; barriers?: any[]; openings?: any[]; props: any[]
    site?: { perimeter: XY[]; gates: string[] }
    ops?: any
    context: any
  }
  export const EDITIONS: string[]
  export function loadEdition(name: string): Promise<Edition>
}
declare module '@map/core/project.js' {
  export const LAT0: number
  export const LON0: number
  /** Map metres (x east, y north of the origin) to [lon, lat]. */
  export function toWgs(x: number, y: number): [number, number]
}

declare module '@map/core/walkgrid.js' {
  export interface WalkGrid { w: number; h: number; cell: number; x0: number; y0: number; cells: Uint8Array; enclosure?: Uint8Array }
  export const UNKNOWN: 0, WALK: 1, BLOCK: 2
  export function buildWalkGrid(ed: unknown, cell?: number): WalkGrid
  export function idx(g: WalkGrid, x: number, y: number): number
  export function cellXY(g: WalkGrid, i: number): [number, number]
}
declare module '@map/core/astar.js' {
  import type { WalkGrid } from '@map/core/walkgrid.js'
  export function astar(g: WalkGrid, from: [number, number], to: [number, number], cost?: (i: number) => number): [number, number][] | null
  export function nearestWalkable(g: WalkGrid, i: number, maxR?: number): number
  export function pathLength(p: [number, number][]): number
}
declare module '@map/core/heat.js' {
  import type { WalkGrid } from '@map/core/walkgrid.js'
  export interface Field { w: number; h: number; cell: number; x0: number; y0: number; mask: Uint8Array; values: Float32Array }
  export function createField(walk: WalkGrid, cell?: number): Field
  export function demoHeat(ed: unknown, field: Field, t?: number): Field
  export const RAMP: [number, number[]][]
  export function rampColor(d: number): number[]
  export const HEAT_STEPS: [string, string][]
}
declare module '@map/editions/themes.js' {
  export interface Theme { id: string; name: string; tagline: string; mode: 'light' | 'dark'; accent: string; accentInk: string; ink: string; inkSoft: string; panel: string; panelSolid: string; hairline: string; land: string; font: string; display?: string; [k: string]: any }
  export const THEMES: Record<string, Theme>
  /** tier: 1 always shown, 2 when the site fills the screen, 3 when zoomed into an area, 0 never (staff). */
  export const CATEGORIES: Record<string, { label: string; group: string; icon: string; always?: boolean; tier: 0 | 1 | 2 | 3 }>
  /** What fans may see: not staff or production places (tier 0), not fence gates that duplicate an entrance. */
  export function isFanPlace(p: { cat: string; same_as?: string } | null | undefined): boolean
  export function applyTheme(theme: Theme, el?: HTMLElement): void
  export function pinColor(theme: Theme, cat: string): string
}
declare module '@map/ui/icons.js' {
  export function iconSvg(key: string, size?: number): string
}
declare module '@map/render2d/map2d.js' {
  export interface MapHandle {
    kind: '2d' | '3d'
    on(evt: 'select', fn: (p: import('@map/core/data.js').Place | null) => void): void
    on(evt: 'view', fn: (v: { cx?: number; cy?: number; mpp: number; bearing?: number }) => void): void
    fit(box?: [number, number, number, number], pad?: number): void
    flyTo(x: number, y: number, mpp?: number, ms?: number): void
    project(x: number, y: number, z?: number): [number, number] | null
    readonly view: { cx?: number; cy?: number; mpp: number; bearing?: number }
    /** The scene's light: 'dark' for a night 3D scene. */
    readonly mode: 'light' | 'dark'
    /** Screen edges covered by the page's UI (px; fit() frames the rest) and its panels' rectangles. */
    setPadding(p: { top?: number; bottom?: number; left?: number; right?: number; rects?: [number, number, number, number][] }): void
    zoomBy(k: number): void
    setHeat(field: import('@map/core/heat.js').Field | null): void
    setRoute(path: [number, number][] | null): void
    select(id: string | null): void
    setLayers(o: { accuracy?: boolean; hiddenCats?: Set<string> }): void
    setPlaceStates(states: Record<string, string>): void
    destroy(): void
  }
  export function createMap2D(el: HTMLElement, ed: unknown, theme: unknown): MapHandle
}
declare module '@map/render3d/map3d.js' {
  import type { MapHandle } from '@map/render2d/map2d.js'
  export interface Map3DHandle extends MapHandle {
    on(evt: 'select', fn: (p: import('@map/core/data.js').Place | null) => void): void
    on(evt: 'view', fn: (v: { cx?: number; cy?: number; mpp: number; bearing?: number }) => void): void
    on(evt: 'follow', fn: (mode: 'off' | 'north' | 'heading') => void): void
    setTilt(deg: number): void
    setMe(x: number | null, y?: number, headingDeg?: number | null, accuracyM?: number): void
    setFollow(mode: 'off' | 'north' | 'heading'): void
    readonly follow: 'off' | 'north' | 'heading'
    setPadding(p: { top?: number; bottom?: number; left?: number; right?: number; rects?: [number, number, number, number][] }): void
    setTarget(x: number | null, y?: number, label?: string | null): void
  }
  export function hasWebGL(): boolean
  export function createMap3D(el: HTMLElement, ed: unknown, theme: unknown, opts?: { detail?: 'tilt' | 'full'; time?: 'day' | 'night' }): Map3DHandle
}
