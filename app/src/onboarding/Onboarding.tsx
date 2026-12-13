import { useEffect, useRef, useState } from 'react'
import { clearResetNote, resetNote } from './bandCheck'
import { AnimatePresence, motion } from 'motion/react'
import type { PartnerBackend } from '@vendor/backend/partnerTypes'
import { INTERESTS, type AgeBand, type Interest, type Language } from '@vendor/lib/partnerRules'
import { INTEREST_LABEL } from '@vendor/lib/partnerLabels'
import {
  LOCATION_HELP, LOCATION_MINOR, bandCode, defaultLanguage, finish, linkProfile, outcome, setOnboardingOpen, shouldAutoOpen, useOnboardingOpen,
} from './store'
import type { Choices } from './store'
import { profiles } from './profiles'
import './onboarding.css'

type Step = 'link' | 'linking' | 'choices' | 'done'
const LINK_MS = 1500 // the simulated tap
const SHOWN_MS = 700 // "Linked" stays a moment before the choices
const QUEST_MS = 1100 // "You're in" stays a moment before the quest
/**
 * A save slower than this goes on in the background. With other SideQuest tabs open, the save runs in the
 * tab that holds the demo night; a hidden, throttled one can take up to 12 s to answer.
 */
export const SLOW_SAVE_MS = 3000
export const LATE_SAVE_FAILED = "Your wristband settings didn't save."
const MAX_INTERESTS = 5
const AGES: { id: AgeBand; label: string }[] = [
  { id: '14-15', label: 'Under 16' }, { id: '16-17', label: '16–17' }, { id: '18+', label: '18+' },
]
const LANGS: { id: Language; label: string }[] = [{ id: 'en', label: 'English' }, { id: 'ro', label: 'Română' }]
const SPRING = { type: 'spring', stiffness: 380, damping: 38, mass: 0.9 } as const
const FADE = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -8 }, transition: { duration: 0.22 } }

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, reducedMotion() ? Math.min(ms, 200) : ms))

/** Small round button in the top bar: opens the wristband sheet again. */
export function ProfileButton() {
  const open = useOnboardingOpen()
  const linked = outcome() === 'linked'
  return (
    <button className="chip glass profile-btn" onClick={() => setOnboardingOpen(true)} aria-expanded={open}
      aria-label={linked ? 'Your wristband' : 'Link your wristband'}>
      <WristIcon />
      {!linked && <span className="profile-dot" />}
    </button>
  )
}

/**
 * The first-run sheet. `onStartMission`, when given, is the one button after linking that starts
 * the demo quest; the quest itself belongs to the quests code.
 */
export function Onboarding({ band, onStartMission, backend = profiles }: {
  band: string
  /**
   * Starts the first quest: partner quest first when the fan turned partner perks on. It waits, at the
   * night's own pace, until a quest is live; `signal` aborts the wait when the fan closes the sheet.
   */
  onStartMission?: (o: { partnerFirst: boolean; signal: AbortSignal }) => Promise<string | void> | void
  backend?: Pick<PartnerBackend, 'saveProfile' | 'getMine'>
}) {
  const open = useOnboardingOpen()
  const [step, setStep] = useState<Step>('link')
  const [age, setAge] = useState<AgeBand | null>(null)
  const [interests, setInterests] = useState<Interest[]>([])
  const [language, setLanguage] = useState<Language>(defaultLanguage)
  const [partnerOn, setPartnerOn] = useState(false)
  const [locationOn, setLocationOn] = useState(false)
  const [saving, setSaving] = useState(false)
  const [lateError, setLateError] = useState(false) // a save that went on in the background failed
  const lastChoices = useRef<Choices | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [mission, setMission] = useState(false)
  const [note, setNote] = useState(resetNote) // "The demo was reset", after /demo/ Reset cleared the link
  const alive = useRef(true)
  const waiting = useRef<AbortController | null>(null)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, []) // StrictMode mounts twice

  useEffect(() => { if (shouldAutoOpen()) setOnboardingOpen(true) }, [])

  // Each time it opens: an existing profile goes straight to the choices, filled in.
  // Closing the sheet, however it closes, stops waiting for the first quest.
  const wasOpen = useRef(false)
  useEffect(() => {
    const closing = wasOpen.current && !open
    wasOpen.current = open
    if (open) return
    waiting.current?.abort(); waiting.current = null
    if (closing && note) { clearResetNote(); setNote(null) } // the reset note is read once
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return
    setError(null); setSaving(false); setMission(false)
    setStep(outcome() === 'linked' ? 'choices' : 'link')
    backend.getMine(band).then(({ profile: p }) => {
      if (!p || !alive.current) return
      setAge(p.age_band); setInterests(p.interests); setLanguage(p.language === 'ro' ? 'ro' : 'en')
      setPartnerOn(p.switches.partner_offers)
      setLocationOn(p.switches.location)
      setStep((s) => (s === 'link' ? 'choices' : s))
    }, () => {})
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') skip() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }) // eslint-disable-line react-hooks/exhaustive-deps

  function skip() {
    if (saving) return
    finish('skipped')
    setOnboardingOpen(false)
  }

  async function tapBand() {
    setStep('linking')
    await wait(LINK_MS)
    if (!alive.current) return
    setStep('choices')
  }

  const adult = age === '18+'
  const canShare = age !== '14-15'
  function chooseAge(a: AgeBand) {
    setAge(a)
    if (a !== '18+') setPartnerOn(false)
    if (a === '14-15') setLocationOn(false)
  }
  function toggleInterest(i: Interest) {
    setInterests((list) => (list.includes(i) ? list.filter((x) => x !== i) : list.length < MAX_INTERESTS ? [...list, i] : list))
  }

  async function save(startMission: boolean) {
    if (!age || saving) return
    setSaving(true); setError(null); setLateError(false)
    const choices: Choices = { age_band: age, interests, language, partner_offers: adult && partnerOn, location: canShare && locationOn }
    lastChoices.current = choices
    const saved = linkProfile(backend, band, choices)
    let slow: ReturnType<typeof setTimeout> | undefined
    const outcome = await Promise.race([
      saved.then(() => 'saved' as const, (e: unknown) => e),
      new Promise<'slow'>((res) => { slow = setTimeout(() => res('slow'), SLOW_SAVE_MS) }),
    ])
    clearTimeout(slow)
    if (outcome === 'slow') {
      // Go on; the save finishes in the background. Only a final failure says anything.
      saved.catch(() => { if (alive.current) setLateError(true) })
    } else if (outcome !== 'saved') {
      if (alive.current) { setSaving(false); setError(outcome instanceof Error ? outcome.message : 'Could not save. Try again.') }
      return
    }
    if (!alive.current) return
    setSaving(false); setMission(startMission); setStep('done')
    if (startMission) {
      await wait(QUEST_MS)
      // The sheet stays, calm, until a quest is live (usually at once); then the offer pops up on the map.
      const ctl = new AbortController()
      waiting.current = ctl
      try { await onStartMission?.({ partnerFirst: adult && partnerOn, signal: ctl.signal }) } catch { /* the map still works */ }
      if (alive.current && !ctl.signal.aborted) setOnboardingOpen(false)
    }
  }

  function retryLateSave() {
    const c = lastChoices.current
    setLateError(false)
    if (c) linkProfile(backend, band, c).catch(() => { if (alive.current) setLateError(true) })
  }

  const code = bandCode(band)
  return (
    <>
    {lateError && (
      <div className="toast glass-thick warn onb-late" role="alert">
        {LATE_SAVE_FAILED} <button className="btn ghost" onClick={retryLateSave}>Try again</button>
      </div>
    )}
    <AnimatePresence>
      {open && (
        <div className="onb-root">
          <motion.div className="onb-scrim" onClick={skip}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} />
          <motion.section className="onb-sheet glass-thick" role="dialog" aria-modal="true" aria-labelledby="onb-title"
            initial={{ y: '110%' }} animate={{ y: 0 }} exit={{ y: '110%' }} transition={SPRING}>
            <AnimatePresence mode="wait" initial={false}>
              {(step === 'link' || step === 'linking') && (
                <motion.div key="link" className="onb-step" {...FADE}>
                  <BandArt state={step === 'linking' ? 'linking' : 'idle'} />
                  {note && <p className="onb-reset" role="status">{note}</p>}
                  <h2 id="onb-title">Link your wristband</h2>
                  <p className="onb-lead">Hold your NIBIRU wristband to the back of your phone. Your quests and perks follow it.</p>
                  <div className="onb-actions">
                    <button className="btn primary block" onClick={tapBand} disabled={step === 'linking'}>
                      {step === 'linking' ? 'Hold still…' : 'Tap wristband'}
                    </button>
                    <button className="btn ghost block" onClick={skip}>Not now</button>
                  </div>
                  <p className="onb-fine">Demo: the tap is simulated. No account, nothing to type.</p>
                </motion.div>
              )}
              {step === 'choices' && (
                <motion.div key="choices" className="onb-step onb-choices" {...FADE}>
                  <div className="onb-linked"><CheckIcon /> Linked · {code}</div>
                  <h2 id="onb-title">Make it yours</h2>
                  <p className="onb-lead">A few quick choices. Change them any time in the Wristband tab.</p>

                  <div className="onb-field">
                    <span className="onb-label" id="onb-age">Your age</span>
                    <div className="onb-seg" role="radiogroup" aria-labelledby="onb-age">
                      {AGES.map((a) => (
                        <button key={a.id} role="radio" aria-checked={age === a.id} onClick={() => chooseAge(a.id)}>{a.label}</button>
                      ))}
                    </div>
                  </div>

                  <div className="onb-field">
                    <span className="onb-label">What are you into? <span className="onb-opt">Up to {MAX_INTERESTS}</span></span>
                    <div className="onb-chips">
                      {INTERESTS.map((i) => {
                        const on = interests.includes(i)
                        return (
                          <button key={i} className="onb-chip" aria-pressed={on} onClick={() => toggleInterest(i)}
                            disabled={!on && interests.length >= MAX_INTERESTS}>{INTEREST_LABEL[i]}</button>
                        )
                      })}
                    </div>
                  </div>

                  <label className={'onb-switch' + (adult ? '' : ' off')}>
                    <span className="onb-switch-text">
                      <span className="onb-label">Partner perks</span>
                      <span className="onb-help">
                        {adult
                          ? 'Sponsors can offer you quests with real rewards, like Fast Lane or a free sample. They only ever see totals, never you.'
                          : 'Quests with sponsor rewards are for 18 and over.'}
                      </span>
                    </span>
                    <input type="checkbox" role="switch" checked={adult && partnerOn} disabled={!adult}
                      onChange={(e) => setPartnerOn(e.target.checked)} aria-label="Partner perks" />
                  </label>

                  <label className={'onb-switch' + (canShare ? '' : ' off')}>
                    <span className="onb-switch-text">
                      <span className="onb-label">Share my location</span>
                      <span className="onb-help">{canShare ? LOCATION_HELP : LOCATION_MINOR}</span>
                    </span>
                    <input type="checkbox" role="switch" checked={canShare && locationOn} disabled={!canShare}
                      onChange={(e) => setLocationOn(e.target.checked)} aria-label="Share my location" />
                  </label>

                  <div className="onb-field onb-inline">
                    <span className="onb-label" id="onb-lang">Offers in</span>
                    <div className="onb-seg small" role="radiogroup" aria-labelledby="onb-lang">
                      {LANGS.map((l) => (
                        <button key={l.id} role="radio" aria-checked={language === l.id} onClick={() => setLanguage(l.id)}>{l.label}</button>
                      ))}
                    </div>
                  </div>

                  {error && <p className="onb-error" role="alert">{error}</p>}
                  <div className="onb-actions">
                    <button className="btn primary block" disabled={!age || saving} onClick={() => save(!!onStartMission)}>
                      {saving ? 'Saving…' : onStartMission ? 'Try your first quest' : 'Done'}
                    </button>
                    {onStartMission
                      ? <button className="btn ghost block" disabled={!age || saving} onClick={() => save(false)}>Save, I'll explore</button>
                      : <button className="btn ghost block" onClick={skip}>Not now</button>}
                    {!age && <p className="onb-fine">Choose your age to continue.</p>}
                  </div>
                </motion.div>
              )}
              {step === 'done' && (
                <motion.div key="done" className="onb-step onb-done" {...FADE}>
                  <div className="onb-done-mark"><CheckIcon /></div>
                  <h2 id="onb-title">You're in</h2>
                  <p className="onb-lead">
                    {code}{adult && partnerOn ? ' · Partner perks on' : ''}{canShare && locationOn ? ' · Location on' : ''}{interests.length ? ` · ${interests.map((i) => INTEREST_LABEL[i]).join(', ')}` : ''}
                  </p>
                  {mission
                    ? (
                      <>
                        <p className="onb-starting"><span className="onb-spinner" /> Getting your first quest…</p>
                        <div className="onb-actions">
                          <button className="btn ghost block" onClick={() => setOnboardingOpen(false)}>Explore the map instead</button>
                        </div>
                      </>
                    )
                    : (
                      <div className="onb-actions">
                        <button className="btn primary block" onClick={() => setOnboardingOpen(false)}>Explore the map</button>
                      </div>
                    )}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.section>
        </div>
      )}
    </AnimatePresence>
    </>
  )
}

/** A wristband seen from above, with its chip, and the rings of the tap. */
function BandArt({ state }: { state: 'idle' | 'linking' }) {
  return (
    <div className={'onb-art ' + state} aria-hidden="true">
      <span className="onb-ring r1" /><span className="onb-ring r2" /><span className="onb-ring r3" />
      <svg viewBox="0 0 120 120" className="onb-band">
        <defs>
          <linearGradient id="onb-strap" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="var(--ink)" stopOpacity=".92" />
            <stop offset="1" stopColor="var(--ink)" stopOpacity=".72" />
          </linearGradient>
        </defs>
        <rect x="14" y="44" width="92" height="32" rx="16" fill="url(#onb-strap)" />
        <rect x="20" y="58" width="80" height="4" rx="2" fill="var(--panel-solid)" opacity=".18" />
        <circle cx="60" cy="60" r="19" fill="var(--panel-solid)" />
        <circle cx="60" cy="60" r="19" fill="none" stroke="var(--accent)" strokeWidth="2.5" className="onb-chip-ring" />
        <path d="M54 54a8.5 8.5 0 0 1 0 12M58.5 51a13 13 0 0 1 0 18M63 48a17.5 17.5 0 0 1 0 24" fill="none"
          stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" className="onb-waves" />
      </svg>
    </div>
  )
}

const CheckIcon = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.2 4.2L19 7" />
  </svg>
)
const WristIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="2.5" y="8.5" width="19" height="7" rx="3.5" /><circle cx="12" cy="12" r="2.2" />
  </svg>
)
