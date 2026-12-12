import { useEffect, useState } from 'react'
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
  const select = (p: Place | null) => { setPlace(p); if (p) setDetent('peek') }

  return (
    <>
      <MapView data={data} onSelect={select}>
        <Selection id={place?.id ?? null} />
      </MapView>
      <TopBar
        brand={data.theme.name}
        clock={live.loaded ? formatClock(live.clock.clock) : '--:--'}
        clockNote={live.loaded ? CLOCK_NOTE[live.clock.status] : 'Connecting'}
        chips={<ConnectionChip clock={live.clock} loaded={live.loaded} onClick={() => setDemo((d) => !d)} />}
      />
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
      />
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
