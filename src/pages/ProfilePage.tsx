import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Mine, ProfileInput } from '../backend/partnerTypes'
import { getVirtualBand } from '../lib/band'
import { partner } from '../lib/partnerApi'
import { INTEREST_LABEL, LANGUAGE_LABEL, SWITCH_LABEL } from '../lib/partnerLabels'
import { INTERESTS, allowedSwitches, type AgeBand, type Interest, type Language, type SwitchName } from '../lib/partnerRules'

const SWITCH_NOTE: Record<SwitchName, string> = {
  personalised_quests: 'Stored only, not used in this demo yet.',
  location: 'Stored only, not used in this demo yet.',
  partner_offers: 'Offers from activations near your last tap. At most one an hour.',
}
const NO_SWITCHES = { personalised_quests: false, location: false, partner_offers: false }
type Draft = Omit<ProfileInput, 'age_band'> & { age_band: AgeBand | '' }
const BLANK: Draft = { age_band: '', interests: [], language: 'ro', switches: NO_SWITCHES }

export default function ProfilePage() {
  const [band_id] = useState(getVirtualBand)
  const [mine, setMine] = useState<Mine>()
  const [draft, setDraft] = useState<Draft>(BLANK)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const show = useCallback((next: Mine) => {
    setMine(next)
    if (next.profile) {
      const { age_band, interests, language, switches } = next.profile
      setDraft({ age_band, interests, language, switches })
    } else setDraft(BLANK)
  }, [])
  useEffect(() => {
    partner.getMine(band_id).then(show, () => setMessage('Could not load your profile. Check your connection.'))
  }, [band_id, show])

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try {
      await action()
      show(await partner.getMine(band_id))
      setMessage(done)
    } catch {
      setMessage('That did not work. Check your connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const allowed = draft.age_band ? allowedSwitches(draft.age_band) : []
  const toggleInterest = (i: Interest) =>
    setDraft((d) => ({
      ...d,
      interests: d.interests.includes(i) ? d.interests.filter((x) => x !== i) : [...d.interests, i].slice(0, 5),
    }))

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-4 p-4">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl">Your profile</h1>
          <p className="font-mono text-xs text-white/60">band {band_id.slice(0, 8)}</p>
        </div>
        <Link to="/tap" className="flex min-h-11 items-center text-sm text-sea">
          Back to the map
        </Link>
      </header>
      <p className="text-sm text-white/70">
        Optional. You can play without it. No name or email, and every switch starts off.
      </p>

      <Panel title="About you">
        <Chips
          label="Age"
          options={(['14-15', '16-17', '18+'] as AgeBand[]).map((a) => [a, a.replace('-', '–')])}
          selected={[draft.age_band]}
          onPick={(age_band) => setDraft((d) => ({ ...d, age_band: age_band as AgeBand }))}
        />
        <Chips
          label="Interests (up to 5)"
          options={INTERESTS.map((i) => [i, INTEREST_LABEL[i]])}
          selected={draft.interests}
          onPick={(i) => toggleInterest(i as Interest)}
        />
        <Chips
          label="Language"
          options={(['ro', 'en', 'other'] as Language[]).map((l) => [l, LANGUAGE_LABEL[l]])}
          selected={[draft.language]}
          onPick={(language) => setDraft((d) => ({ ...d, language: language as Language }))}
        />
      </Panel>

      <Panel title="What you allow">
        {!draft.age_band && <p className="text-sm text-white/70">Choose your age to see the switches.</p>}
        {draft.age_band === '14-15' && <p className="text-sm text-white/70">Under 16 there is nothing to switch on.</p>}
        {allowed.map((s) => (
          <label key={s} className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
            <span>
              <span className="block font-semibold">{SWITCH_LABEL[s]}</span>
              <span className="block text-sm text-white/70">{SWITCH_NOTE[s]}</span>
            </span>
            <input
              type="checkbox"
              checked={draft.switches[s]}
              onChange={(e) => setDraft((d) => ({ ...d, switches: { ...d.switches, [s]: e.target.checked } }))}
              className="h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-white/20 transition checked:bg-ok"
            />
          </label>
        ))}
        <p className="text-sm text-white/60">Safety messages always reach you.</p>
      </Panel>

      <button
        onClick={() =>
          draft.age_band && run(() => partner.saveProfile(band_id, { ...draft, age_band: draft.age_band as AgeBand }), 'Saved.')
        }
        disabled={busy || !draft.age_band}
        className="min-h-12 rounded-2xl bg-hot py-3 font-bold text-night active:scale-95 disabled:opacity-60"
      >
        Save
      </button>
      {message && (
        <p role="status" className="text-center text-sm text-white/80">
          {message}
        </p>
      )}

      {mine?.profile && (
        <Panel title="My data">
          <p className="text-sm text-white/70">
            Age {mine.profile.age_band}, {LANGUAGE_LABEL[mine.profile.language]},{' '}
            {mine.profile.interests.map((i) => INTEREST_LABEL[i]).join(', ') || 'no interests'}.
          </p>
          <p className="text-sm text-white/70">
            <strong className="text-white">Who sees what:</strong> partners see rounded counts only, never you or your band.
            Ops sees campaign counts only.
          </p>
          <ul className="space-y-1 text-xs text-white/70">
            {mine.log.length === 0 && <li>No switch has been changed.</li>}
            {[...mine.log].reverse().map((e, n) => (
              <li key={n} className="flex justify-between gap-3">
                <span>
                  {SWITCH_LABEL[e.switch]} <strong className={e.value ? 'text-ok' : 'text-warn'}>{e.value ? 'on' : 'off'}</strong>
                </span>
                <span className="font-mono tabular-nums">
                  {new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · age {e.age_band}
                </span>
              </li>
            ))}
          </ul>
          <button
            onClick={() =>
              confirm('Delete your profile, switches and history? This cannot be undone.') &&
              run(() => partner.deleteProfile(band_id), 'Profile deleted.')
            }
            disabled={busy}
            className="min-h-11 w-full rounded-2xl border border-bad py-2 font-semibold text-bad"
          >
            Delete my profile
          </button>
        </Panel>
      )}
    </main>
  )
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-edge bg-panel p-4">
      <h2 className="font-semibold">{title}</h2>
      {children}
    </section>
  )
}

function Chips({ label, options, selected, onPick }: {
  label: string
  options: string[][]
  selected: string[]
  onPick: (value: string) => void
}) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm text-white/70">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([value, text]) => (
          <button
            key={value}
            type="button"
            aria-pressed={selected.includes(value)}
            onClick={() => onPick(value)}
            className={`min-h-11 min-w-11 rounded-full border px-4 text-sm ${
              selected.includes(value) ? 'border-hot bg-hot font-bold text-night' : 'border-edge text-white/80'
            }`}
          >
            {text}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
