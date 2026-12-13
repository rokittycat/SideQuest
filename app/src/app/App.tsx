import { useEffect, useMemo, useRef, useState } from 'react'
import type { Place } from '@map/core/data.js'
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
import { formatClock } from '@vendor/lib/entities'
import { DemoPanel } from './DemoPanel'
import { Emergency } from './Emergency'
import type { ClockView } from '../live/clock'
import { useCrowd, type Crowd } from '../map/useCrowd'
import { Legend } from '../map/Legend'
import { createRouter, type Route } from '../map/routing'
import { destinationOf } from '../map/crowd'
import { routeFrame, showRiver } from '../map/river'
import { MeDot, WalkCapsule } from '../map/MeDot'
import { is3D } from '../map/viewMode'
import { ViewSwitch } from '../map/ViewSwitch'
import { Recenter } from '../map/Recenter'
import { FindBar } from '../map/FindBar'
import { ARRIVED_NOTE_MS, isHere, watchArrival } from '../map/arrival'
import { pointAlong, position, usePositionValue } from '../map/usePosition'
import { useQuestFlow } from '../quests/useQuestFlow'
import { questDest } from '../quests/questFlow'
import { QuestLayer, type MissionCtx } from '../quests/QuestLayer'
import { DEMO_GAP_MS, MIN_GAP_MS } from '../quests/missions'
import { startDemoMission } from '../quests/demoMission'
import { QuestsTab } from '../quests/QuestsTab'
import { PlaceBody, PlaceHeader } from '../places/PlaceSheet'
import { entityName } from '@vendor/lib/entities'
import { byPlace, entityIdOf } from '../live/entityIds'
import { Onboarding, ProfileButton } from '../onboarding/Onboarding'
import { WristbandTab, WRISTBAND_ICON } from '../onboarding/WristbandTab'
import { profiles } from '../onboarding/profiles'
import { forgetIfReset } from '../onboarding/bandCheck'
import { startLocationShare } from '../live/locationShare'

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
  const entities = useMemo(() => byPlace(live.state.entities), [live.state.entities])
  const crowd = useCrowd(data.ed, entities, live.clock.clock, live.loaded)
  const router = useMemo(() => createRouter(data.ed), [data.ed])
  const [nav, setNav] = useState<{ placeId: string; route: Route | null } | null>(null)
  // Start the demo dot on the walkway 30 m from the Central Stage towards The Fool: on the stage's own
  // crowd point it would sit on the stage pin.
  useEffect(() => {
    const at = destinationOf(data.ed.placeById.get('center-stage')!), fool = data.ed.placeById.get('the-fool')
    const r = fool && router.routeTo(at, destinationOf(fool))
    position.init(r ? pointAlong(r.path, Math.min(30, r.metres / 2)) : at)
  }, [data.ed, router])
  // Phone location telemetry for /ops, tied to the wristband profile (kept only while its location switch is on)
  useEffect(() => startLocationShare({ band: live.band, share: profiles.shareLocation }), [live.band])
  // /demo/ Reset wipes the profiles: a band still marked linked here starts the first run again, with a fresh band.
  // Once the link is cleared the page must reload, even if this effect was already cleaned up (StrictMode runs it twice).
  useEffect(() => {
    const check = () => { void forgetIfReset(profiles, live.band).then((gone) => { if (gone) location.reload() }) }
    check()
    const id = setInterval(check, mode === 'local' ? 2000 : 15_000)
    return () => clearInterval(id)
  }, [live.band])
  const select = (p: Place | null) => {
    setPlace(p)
    if (p) setDetent('half')
    if (p) setNav((n) => (n && n.placeId !== p.id ? null : n)) // a different place: its own route, not the old one
  }
  const directions = (p: Place) => {
    const from = position.get().pos
    if (isHere(from, destinationOf(p))) { arrive(p); return } // already there: no route to draw
    setNav({ placeId: p.id, route: from && router.routeTo(from, destinationOf(p), crowd.field) })
  }
  // Deep link for rehearsal and screenshots: ?select=<place id>&directions=1
  useEffect(() => {
    const q = new URLSearchParams(location.search), p = data.ed.placeById.get(q.get('select') ?? '')
    if (!p) return
    const t = setTimeout(() => { select(p); if (q.get('directions') === '1') directions(p) }, 600)
    return () => clearTimeout(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const nameOf = (id: string) => data.ed.placeById.get(id)?.name ?? entityName(entityIdOf(id))
  const offersRef = useRef(live.state.offers)
  offersRef.current = live.state.offers
  const navRef = useRef(nav)
  navRef.current = nav
  const questsRef = useRef(live.state.quests)
  const clockRef = useRef({ loaded: live.loaded, clock: live.clock.clock })
  clockRef.current = { loaded: live.loaded, clock: live.clock.clock }
  questsRef.current = live.state.quests
  const quest = useQuestFlow(live.band, nameOf, () => offersRef.current.filter((o) => o.band_id === live.band), {
    // No mission pop-ups while you're walking, or getting directions to somewhere other than where the offer came from.
    busy: (from) => position.get().walking || (!!navRef.current && navRef.current.placeId !== from),
    gapMs: mode === 'local' ? DEMO_GAP_MS : MIN_GAP_MS,
    popup: () => profiles.popup(live.band), // an offer sent at Approve, or near a partner quest, pops up without a tap
    quests: () => questsRef.current,
    night: live.state.sim.night ?? live.state.sim.epoch,
    // Local: finished quests are timed by the festival clock the fan sees, not this phone's wall clock.
    festivalClock: mode === 'local' ? () => (clockRef.current.loaded ? clockRef.current.clock : null) : undefined,
  })
  const missionCtx: MissionCtx = { ed: data.ed, router, field: crowd.field, entities, nameOf, festivalTime: live.loaded ? formatClock(live.clock.clock) : '--:--' }
  const goTo = (id: string) => {
    const p = data.ed.placeById.get(id)
    if (!p) return
    setTab('map'); select(p); directions(p)
  }
  // Accepting a quest shows the way there.
  const activeOffer = quest.flow.s === 'active' ? quest.flow.offer_id : null
  useEffect(() => { if (quest.flow.s === 'active') goTo(questDest(quest.flow.card)) }, [activeOffer]) // eslint-disable-line react-hooks/exhaustive-deps
  // Arriving (a walk ending, Skip, "Move me here", or Directions from where you stand) clears the route
  // and the sheet, and says so for a few seconds. At a quest's destination the quest's own check-in
  // and "passed" screen speak instead.
  const [arrivedNote, setArrivedNote] = useState<{ name: string; at: number } | null>(null)
  const arrive = (p: Place) => {
    setNav(null); setPlace(null); position.clearWalk()
    const questTo = quest.flow.s === 'active' || quest.flow.s === 'pending' ? questDest(quest.flow.card) : null
    if (questTo !== p.id) setArrivedNote({ name: p.name, at: Date.now() })
  }
  const arriveRef = useRef(arrive)
  arriveRef.current = arrive
  const targetRef = useRef<Place | null>(null)
  targetRef.current = (nav && data.ed.placeById.get(nav.placeId)) || place || null
  useEffect(() => watchArrival(
    () => (targetRef.current ? destinationOf(targetRef.current) : null),
    () => { if (targetRef.current) arriveRef.current(targetRef.current) },
  ), [])
  useEffect(() => {
    if (!arrivedNote) return
    const t = setTimeout(() => setArrivedNote(null), ARRIVED_NOTE_MS)
    return () => clearTimeout(t)
  }, [arrivedNote])
  const now = Date.now()
  const walk = () => { if (nav?.route) position.walkAlong(nav.route, live.state.sim.speed) }
  const navHere = nav && place && nav.placeId === place.id ? nav : null
  const walking = usePositionValue((s) => s.walking)

  return (
    <>
      <MapView data={data} onSelect={select}>
        <Selection id={place?.id ?? null} />
        <CrowdLayer crowd={crowd} />
        <RiverLayer route={nav?.route ?? null} label={nav ? data.ed.placeById.get(nav.placeId)?.name ?? null : null} />
        <MeDot route={nav?.route ?? null} />
        <Recenter active={!!nav?.route} />
      </MapView>
      <TopBar
        brand={data.theme.name}
        clock={live.loaded ? formatClock(live.clock.clock) : '--:--'}
        clockNote={mode === 'local' ? undefined /* this phone is the host: Paused/Stalled would only be demo states */ : live.loaded ? CLOCK_NOTE[live.clock.status] : 'Connecting'}
        chips={<><ProfileButton /><ConnectionChip clock={live.clock} loaded={live.loaded} online={quest.online} waiting={quest.waiting} onClick={() => setDemo((d) => !d)} /></>}
      />
      {tab === 'map' && quest.flow.s !== 'active' && quest.flow.s !== 'pending' && <Legend />}
      {tab === 'map' && <ViewSwitch />}
      {/* Gives way to the place sheet, a route, the walk and the active-quest panel (same spot); quest cards sit above it. */}
      {tab === 'map' && !place && !nav && !walking && quest.flow.s !== 'active' && quest.flow.s !== 'pending' && quest.flow.s !== 'accepting' && (
        <FindBar places={data.ed.places} statuses={crowd.statuses} theme={data.theme} onPick={(p) => goTo(p.id)}
          routeMin={(p) => { const from = position.get().pos; return (from && router.routeTo(from, destinationOf(p), crowd.field)?.minutes) ?? null }} />
      )}
      <WalkCapsule />
      {arrivedNote && <div key={arrivedNote.at} className="chip glass arrived-note" role="status" aria-label={`You've arrived at ${arrivedNote.name}`}><span className="dot" /><span className="chip-text">Arrived · {arrivedNote.name}</span></div>}
      {tab === 'quests' && (
        <QuestsTab quest={quest} ctx={missionCtx} now={now}
          onShowRoute={() => quest.flow.s === 'active' && goTo(questDest(quest.flow.card))} />
      )}
      {tab === 'wristband' && (
        <WristbandTab state={live.state} band={live.band} pending={quest.pending} done={quest.done} taps={quest.taps} waiting={quest.waiting} online={quest.online} placeName={nameOf} now={now} />
      )}
      <QuestLayer quest={quest} ctx={missionCtx} onGo={goTo} now={now} onQuestsTab={tab === 'quests'} />
      {demo && <DemoPanel state={live.state} onClose={() => setDemo(false)}
        onTryMission={async () => { const r = await startDemoMission(quest, data.ed, { timeoutMs: 30_000 }); if (r === 'tapped') { setDemo(false); setTab('map') } return r }} />}
      <LocalHost />
      <Onboarding band={live.band} onStartMission={mode === 'local'
        ? async ({ partnerFirst, signal }) => {
          setDemo(false); setTab('map'); setPlace(null)
          return startDemoMission(quest, data.ed, { partnerFirst, signal })
        } : undefined} />
      <Emergency message={live.state.emergency} />
      <TabBar
        active={tab}
        onChange={setTab}
        tabs={[{ id: 'map', label: 'Map', icon: ICON.map }, { id: 'quests', label: 'Quests', icon: ICON.quests },
          { id: 'wristband', label: 'Wristband', icon: WRISTBAND_ICON }]}
      />
      <Sheet
        open={!!place && tab === 'map'}
        detent={detent}
        onDetentChange={setDetent}
        onClose={() => setPlace(null)}
        header={place && <PlaceHeader place={place} status={crowd.statuses[place.id]} />}
      >
        {place && (
          <PlaceBody
            place={place} ed={data.ed} statuses={crowd.statuses} entities={entities} crowdAt={crowd.at} now={now}
            router={router} field={crowd.field} nav={navHere}
            questHere={(quest.flow.s === 'active' || quest.flow.s === 'pending') && questDest(quest.flow.card) === place.id}
            onDirections={directions} onWalk={walk} onSelect={select} onTap={quest.tapAt}
          />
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

function ConnectionChip({ clock, loaded, online, waiting, onClick }: {
  clock: ClockView; loaded: boolean; online: boolean; waiting: number; onClick: () => void
}) {
  if (!online || waiting > 0) {
    const text = online ? `Syncing ${waiting}` : waiting ? `Offline · ${waiting} to sync` : 'Offline'
    return (
      <button className="chip glass warn" onClick={onClick} role="status" aria-label={`${text}. Demo controls`}>
        <span className="dot" /><span className="chip-text">{text}</span>
      </button>
    )
  }
  const label = mode === 'local' ? 'Demo night' : !loaded ? 'Live · connecting' : clock.status === 'running' ? 'Live' : `Live · ${CLOCK_NOTE[clock.status]!.toLowerCase()}`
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

function RiverLayer({ route, label }: { route: Route | null; label: string | null }) {
  const map = useMapHandle()
  useEffect(() => {
    if (!map) return
    showRiver(map, route)
    if (is3D(map)) {
      // 3D: heading-up follow on the way, a beacon on the destination, the scene kept between the
      // legend and the half sheet. Without a route: the free area above the tab bar, camera released.
      // With a route, the top edge clears the 2D | 3D switch and Recenter (the beacon chip stays below
      // them), and their column is kept free of pins.
      const W = window.innerWidth, H = window.innerHeight
      map.setPadding(route
        ? { top: 200, bottom: Math.round(H * 0.5) + 90, rects: [[W - 130, 0, W, 200]] }
        : { top: 110, bottom: 190, rects: [[W - 100, 0, W, 160]] }) // above the search bar and chips
      const end = route?.path[route.path.length - 1]
      if (end) { map.setTarget(end[0], end[1], label); map.setFollow('heading') } else { map.setTarget(null); map.setFollow('off') }
      return
    }
    if (route) {
      // Frame the route between the legend (top) and the half-height place sheet (bottom half).
      const xs = route.path.map((p) => p[0]), ys = route.path.map((p) => p[1])
      const W = window.innerWidth, H = window.innerHeight
      map.setPadding({ top: 150, rects: [[0, 0, W, 150]] }) // the top bar and legend: keep labels out from under them
      map.fit(routeFrame([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
        { width: W, height: H, top: 150, bottom: Math.round(H * 0.5) - 36, side: 40 }), 0)
    }
  }, [map, route, label])
  return null
}
