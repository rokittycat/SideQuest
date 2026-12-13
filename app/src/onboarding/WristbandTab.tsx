// The Wristband tab: link status, the rewards you've won, your taps, and your choices.
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import type { PartnerBackend } from '@vendor/backend/partnerTypes'
import type { LiveState, TapEvent } from '@vendor/lib/types'
import type { Profile } from '@vendor/lib/partnerRules'
import { INTEREST_LABEL, REWARD_LABEL } from '@vendor/lib/partnerLabels'
import { LOCATION_HELP, LOCATION_MINOR, bandCode, outcome, setOnboardingOpen, useOnboardingOpen } from './store'
import { profiles } from './profiles'
import { ago, markUsed, myRewards, myTaps, usedRewards, type DoneLike, type LoggedTap, type RewardRow } from './wristband'

const AGE_LABEL: Record<Profile['age_band'], string> = { '14-15': 'Under 16', '16-17': '16–17', '18+': '18+' }
const UNDO_MS = 5000

/** Reloads the saved profile whenever the link sheet closes. */
function useProfile(band: string, backend: Pick<PartnerBackend, 'getMine'>) {
  const open = useOnboardingOpen()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (open) return
    let live = true
    backend.getMine(band).then((m) => { if (live) setProfile(m.profile) }, () => {})
    return () => { live = false }
  }, [open, band, backend, tick])
  return [profile, () => setTick((t) => t + 1)] as const
}

export function WristbandTab({ state, band, pending, done, taps: log, waiting, online, placeName, now, backend = profiles }: {
  state: LiveState
  band: string
  /** Taps still in the offline outbox, when the quest code exports them. */
  pending?: TapEvent[]
  /** Missions this phone finished (the quest code's list), for rewards won offline. */
  done?: DoneLike[]
  /** The phone's log of answered taps (the quest code's). Without it, only the last few minutes show. */
  taps?: LoggedTap[]
  waiting: number
  online: boolean
  /** Place name from a place id. */
  placeName: (entityId: string) => string
  now: number
  backend?: Pick<PartnerBackend, 'getMine' | 'saveProfile'>
}) {
  const [profile, reload] = useProfile(band, backend)
  const linked = outcome() === 'linked' && !!profile
  const [used, setUsed] = useState(usedRewards)
  const [showing, setShowing] = useState<RewardRow | null>(null)
  const [undo, setUndo] = useState<RewardRow | null>(null)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    if (!undo) return
    const t = setTimeout(() => setUndo(null), UNDO_MS)
    return () => clearTimeout(t)
  }, [undo])

  const rewards = myRewards(state, band, done)
  const taps = myTaps(state, band, pending, log)
  const unlisted = pending ? 0 : waiting // without the list, say how many are waiting

  function redeem(r: RewardRow, v: boolean) {
    markUsed(r.key, v)
    setUsed(usedRewards())
    setShowing(null)
    setUndo(v ? r : null)
  }

  /** Saves one switch at once (the backend deletes the stored position when location goes off). */
  async function setSwitch(name: 'partner_offers' | 'location', on: boolean) {
    if (!profile || saving) return
    setSaving(true)
    try {
      await backend.saveProfile(band, {
        age_band: profile.age_band, interests: profile.interests, language: profile.language,
        switches: { ...profile.switches, [name]: on },
      })
    } finally {
      setSaving(false)
      reload()
    }
  }

  return (
    <div className="quests-tab wb-tab">
      <h1>Wristband</h1>

      <section className={'wb-band glass' + (linked ? ' on' : '')}>
        <div className="wb-band-art" aria-hidden="true"><span /></div>
        <div className="wb-band-text">
          <span className="wb-band-code">{bandCode(band)}</span>
          <span className="wb-band-state">{linked ? 'Linked to this phone' : 'Not linked yet'}</span>
        </div>
        {!linked && <button className="btn primary wb-band-btn" onClick={() => setOnboardingOpen(true)}>Link</button>}
      </section>

      <section className="card glass">
        <h2>My rewards</h2>
        {rewards.length === 0 && (
          <p className="muted">
            {linked && profile?.switches.partner_offers
              ? 'Nothing yet. Partner quests give you something real, like a free sample or Fast Lane entry.'
              : 'Turn on Partner perks to get quests with real rewards, like a free sample or Fast Lane entry.'}
          </p>
        )}
        {rewards.map((r) => {
          const isUsed = used.has(r.key)
          return (
            <button key={r.key} className={'wb-reward' + (isUsed ? ' used' : '')} onClick={() => setShowing(r)}>
              <span className="wb-reward-what">{REWARD_LABEL[r.reward]}</span>
              <span className="wb-reward-from">{[r.partner, r.place_id && placeName(r.place_id)].filter((x, i, all) => x && all.indexOf(x) === i).join(' · ')}</span>
              <span className="wb-reward-tag">{isUsed ? 'Redeemed' : 'Show'}</span>
            </button>
          )
        })}
      </section>

      <section className="card glass">
        <h2>Taps</h2>
        {!online && <p className="wb-offline"><span className="dot" />Offline. New taps are kept on this phone and sync when you're back online.</p>}
        {unlisted > 0 && <p className="wb-waiting">{unlisted} {unlisted === 1 ? 'tap' : 'taps'} waiting to sync</p>}
        {taps.length === 0 && unlisted === 0 && <p className="muted">{log ? 'No taps yet.' : 'Taps from the last few minutes show here.'} Tap your wristband at any reader: bars, stages, gates.</p>}
        {taps.length > 0 && (
          <ul className="wb-taps">
            {taps.map((t) => (
              <li key={t.key}>
                <span className="wb-tap-place">{placeName(t.place_id)}{t.note && <span className="wb-tap-note">{t.note}</span>}</span>
                <span className={'wb-tap-when' + (t.waiting ? ' waiting' : '')}>{t.waiting ? 'Waiting to sync' : ago(now - t.at)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {linked && profile && (
        <section className="card glass">
          <h2>Profile</h2>
          <dl className="wb-profile">
            <div><dt>Age</dt><dd>{AGE_LABEL[profile.age_band]}</dd></div>
            <div><dt>Into</dt><dd>{profile.interests.length ? profile.interests.map((i) => INTEREST_LABEL[i]).join(', ') : 'Anything'}</dd></div>
          </dl>
          <label className={'onb-switch' + (profile.age_band === '18+' ? '' : ' off')}>
            <span className="onb-switch-text">
              <span className="onb-label">Partner perks</span>
              <span className="onb-help">{profile.age_band === '18+' ? 'Quests with sponsor rewards. Brands only see totals.' : 'For 18 and over.'}</span>
            </span>
            <input type="checkbox" role="switch" aria-label="Partner perks" checked={profile.switches.partner_offers}
              disabled={profile.age_band !== '18+' || saving} onChange={(e) => setSwitch('partner_offers', e.target.checked)} />
          </label>
          <label className={'onb-switch' + (profile.age_band === '14-15' ? ' off' : '')}>
            <span className="onb-switch-text">
              <span className="onb-label">Share my location</span>
              <span className="onb-help">{profile.age_band === '14-15' ? LOCATION_MINOR : LOCATION_HELP}</span>
            </span>
            <input type="checkbox" role="switch" aria-label="Share my location" checked={profile.switches.location}
              disabled={profile.age_band === '14-15' || saving} onChange={(e) => setSwitch('location', e.target.checked)} />
          </label>
          <button className="btn block" onClick={() => setOnboardingOpen(true)}>Edit choices</button>
        </section>
      )}

      {createPortal(<>
      <AnimatePresence>
        {showing && (
          <RewardScreen key="show" reward={showing} used={used.has(showing.key)} band={band} place={showing.place_id ? placeName(showing.place_id) : 'the stand'}
            onRedeemed={() => redeem(showing, true)} onClose={() => setShowing(null)} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {undo && (
          <motion.div className="toast glass good wb-undo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            {REWARD_LABEL[undo.reward]} redeemed
            <button className="wb-undo-btn" onClick={() => redeem(undo, false)}>Undo</button>
          </motion.div>
        )}
      </AnimatePresence>
      </>, document.body)}
    </div>
  )
}

/** Full screen, for the stand staff to read. The moving sheen shows it is live, not a screenshot. */
function RewardScreen({ reward, used, band, place, onRedeemed, onClose }: {
  reward: RewardRow; used: boolean; band: string; place: string; onRedeemed: () => void; onClose: () => void
}) {
  return (
    <motion.div className="wb-show" role="dialog" aria-modal="true" aria-label={`${REWARD_LABEL[reward.reward]} from ${reward.partner}`}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
      <motion.div className={'wb-pass' + (used ? ' used' : '')} initial={{ y: 30, scale: 0.97 }} animate={{ y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 380, damping: 34 }}>
        <div className="wb-pass-sheen" aria-hidden="true" />
        <span className="wb-pass-partner">{reward.partner}</span>
        <span className="wb-pass-reward">{REWARD_LABEL[reward.reward]}</span>
        <span className="wb-pass-where">{used ? 'Redeemed' : `Show this at ${place}`}</span>
        <div className="wb-pass-band"><span>{bandCode(band)}</span><LiveTime /></div>
        <p className="wb-pass-fine">Live clock, this phone's own time. Staff check it against their watch.</p>
        {reward.disclaimer && <p className="wb-pass-fine">{reward.disclaimer}</p>}
        {reward.demo && <p className="wb-pass-fine">Demo data, not a real offer</p>}
      </motion.div>
      <div className="wb-show-actions">
        {!used && <button className="btn primary block" onClick={onRedeemed}>Redeemed at the stand</button>}
        <button className="btn block wb-close" onClick={onClose}>Close</button>
      </div>
    </motion.div>
  )
}

/** The phone's own time, to the second: staff can see the pass is live on this phone, not a screenshot. */
function LiveTime() {
  const [t, setT] = useState(() => new Date())
  useEffect(() => { const id = setInterval(() => setT(new Date()), 1000); return () => clearInterval(id) }, [])
  return <span className="wb-pass-time"><span className="wb-live-dot" aria-hidden="true" />Live {t.toLocaleTimeString('en-GB')}</span>
}

/** Tab bar icon: a wristband with its chip. */
export const WRISTBAND_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="8" width="20" height="8" rx="4"/><circle cx="12" cy="12" r="2.4"/></svg>'
