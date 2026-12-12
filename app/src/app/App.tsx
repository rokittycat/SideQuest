import { useEffect, useMemo, useState } from 'react'
import type { Place } from '@map/core/data.js'
import { CATEGORIES } from '@map/editions/themes.js'
import { loadEditionData, type EditionData } from './edition'
import { MapView } from '../map/MapView'
import { useMapHandle } from '../map/useMapHandle'
import { TopBar } from '../design/TopBar'
import { TabBar } from '../design/TabBar'
import { Sheet, type Detent } from '../design/Sheet'
import { ICON } from '../design/icons'
import { Fps } from '../debug/Fps'
import { useLive } from '../live/useLive'
import { LocalHost } from '../live/LocalHost'
import { mode } from '../live/mode'
import { formatClock } from '@vendor/lib/zones'
import { DemoPanel } from './DemoPanel'
import { Emergency } from './Emergency'
import type { ClockView } from '../live/clock'
import { useCrowd, type Crowd } from '../map/useCrowd'
import { Legend } from '../map/Legend'
import { createRouter, type Route } from '../map/routing'
import { destinationOf } from '../map/crowd'
import { showRiver } from '../map/river'
import { MeDot, WalkCapsule } from '../map/MeDot'
import { position, usePosition } from '../map/usePosition'

const SHOW_FPS = new URLSearchParams(location.search).get('fps') === '1'

export function App() {
  const [data, setData] = useState<EditionData | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { loadEditionData().then(setData, (e) => setError(String(e))) }, [])
  if (error) return <div className="boot">Couldn't load the map. {error}</div>
  if (!data) return <div className="boot">Loading…</div>
  return <Shell data={data} />
}

function Shell({ data }: { data: EditionData }) {
  const [place, setPlace] = useState<Place | null>(null)
  const [detent, setDetent] = useState<Detent>('peek')
  const [tab, setTab] = useState('map')
  const [demo, setDemo] = useState(false)
  const live = useLive()
  const crowd = useCrowd(data.ed, live.state.zones, live.clock.clock, live.loaded)
  const router = useMemo(() => createRouter(data.ed), [data.ed])
  const [nav, setNav] = useState<{ placeId: string; route: Route | null } | null>(null)
  useEffect(() => { position.init(destinationOf(data.ed.placeById.get('center-stage')!)) }, [data.ed])
  const select = (p: Place | null) => { setPlace(p); if (p) setDetent('peek') }
  const directions = (p: Place) => {
    const from = position.get().pos
    setNav({ placeId: p.id, route: from && router.routeTo(from, destinationOf(p), crowd.field) })
  }
  // Deep link for rehearsal and screenshots: ?select=<place id>&directions=1
  useEffect(() => {
    const q = new URLSearchParams(location.search), p = data.ed.placeById.get(q.get('select') ?? '')
    if (!p) return
    const t = setTimeout(() => { select(p); if (q.get('directions') === '1') directions(p) }, 600)
    return () => clearTimeout(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const walk = () => { if (nav?.route) position.walkAlong(nav.route, live.state.sim.speed) }
  const navHere = nav && place && nav.placeId === place.id ? nav : null

  return (
    <>
      <MapView data={data} onSelect={select}>
        <Selection id={place?.id ?? null} />
        <CrowdLayer crowd={crowd} />
        <RiverLayer route={nav?.route ?? null} onArrive={() => setNav(null)} />
        <MeDot />
      </MapView>
      <TopBar
        brand={data.theme.name}
        clock={live.loaded ? formatClock(live.clock.clock) : '--:--'}
        clockNote={live.loaded ? CLOCK_NOTE[live.clock.status] : 'Connecting'}
        chips={<ConnectionChip clock={live.clock} loaded={live.loaded} onClick={() => setDemo((d) => !d)} />}
      />
      {tab === 'map' && <Legend />}
      <WalkCapsule />
      {demo && <DemoPanel state={live.state} onClose={() => setDemo(false)} />}
      <LocalHost />
      <Emergency message={live.state.emergency} />
      <TabBar
        active={tab}
        onChange={setTab}
        tabs={[{ id: 'map', label: 'Map', icon: ICON.map }, { id: 'quests', label: 'Quests', icon: ICON.quests }]}
      />
      <Sheet
        open={!!place}
        detent={detent}
        onDetentChange={setDetent}
        onClose={() => setPlace(null)}
        header={place && (
          <>
            <h2>{place.name}</h2>
            <div className="sub">{CATEGORIES[place.cat]?.label ?? place.cat}</div>
          </>
        )}
      >
        {place && (
          <div className="place-actions">
            {navHere && !navHere.route && <p className="note">No walking route from your position.</p>}
            {navHere?.route && <p className="route-summary"><strong>{Math.max(1, Math.round(navHere.route.minutes))} min walk</strong> · {Math.round(navHere.route.metres)} m</p>}
            <div className="row">
              <button className="btn" onClick={() => directions(place)}>Directions</button>
              {navHere?.route && <button className="btn primary" onClick={walk}>Walk me there</button>}
            </div>
          </div>
        )}
      </Sheet>
      {SHOW_FPS && <Fps />}
    </>
  )
}

function Selection({ id }: { id: string | null }) {
  const map = useMapHandle()
  useEffect(() => { map?.select(id) }, [map, id])
  return null
}

const CLOCK_NOTE: Record<ClockView['status'], string | undefined> = {
  running: undefined, paused: 'Paused', stalled: 'Stalled', estimated: 'Estimated',
}

function ConnectionChip({ clock, loaded, onClick }: { clock: ClockView; loaded: boolean; onClick: () => void }) {
  const label = mode === 'local' ? 'Local · demo' : !loaded ? 'Live · connecting' : clock.status === 'running' ? 'Live' : `Live · ${CLOCK_NOTE[clock.status]!.toLowerCase()}`
  const cls = mode === 'local' || (loaded && clock.status === 'running') ? '' : ' warn'
  return (
    <button className={'chip glass' + cls} onClick={onClick} aria-label={`${label}. Demo controls`}>
      <span className="dot" />{label}
    </button>
  )
}

function CrowdLayer({ crowd }: { crowd: Crowd }) {
  const map = useMapHandle()
  useEffect(() => {
    if (!map) return
    map.setHeat(crowd.field)
    map.setPlaceStates(crowd.statuses)
  }, [map, crowd.version]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

function RiverLayer({ route, onArrive }: { route: Route | null; onArrive: () => void }) {
  const map = useMapHandle()
  const { arrived } = usePosition()
  useEffect(() => {
    if (!map) return
    showRiver(map, route)
    if (route) {
      const xs = route.path.map((p) => p[0]), ys = route.path.map((p) => p[1])
      map.fit([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], 70)
    }
  }, [map, route])
  useEffect(() => { if (arrived && route) onArrive() }, [arrived]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}
