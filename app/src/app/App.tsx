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
  const select = (p: Place | null) => { setPlace(p); if (p) setDetent('peek') }

  return (
    <>
      <MapView data={data} onSelect={select}>
        <Selection id={place?.id ?? null} />
      </MapView>
      <TopBar brand={data.theme.name} clock="23:38" />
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
