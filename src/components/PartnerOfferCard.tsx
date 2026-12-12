import type { Mine } from '../backend/partnerTypes'
import { REWARD_LABEL } from '../lib/partnerLabels'
import { zoneName } from '../lib/zones'

interface Props {
  offer: NonNullable<Mine['offer']>
  language: 'en' | 'ro'
  onAnswer: (interested: boolean) => void
}

// Sits under the map like the other lasting panels: it never covers a zone or a quest card.
export default function PartnerOfferCard({ offer, language, onAnswer }: Props) {
  const copy = offer.copy[language]
  return (
    <section aria-label="Partner offer" className="max-h-56 shrink-0 overflow-y-auto border-t border-sea bg-panel px-3 py-3 text-sm">
      <p className="text-xs uppercase tracking-widest text-sea">
        Partner offer · {offer.partner_name} · {zoneName(offer.activation_zone)}
      </p>
      <p className="mt-1 break-words text-base font-bold">{copy.title}</p>
      <p className="break-words text-white/80">{copy.body}</p>
      {offer.reward !== 'none' && <p className="mt-1 font-semibold text-warn">{REWARD_LABEL[offer.reward]}</p>}
      <div className="mt-2 grid grid-cols-2 gap-3">
        <button onClick={() => onAnswer(false)} className="min-h-11 rounded-2xl border border-white/30 font-semibold text-white/80">
          No thanks
        </button>
        <button onClick={() => onAnswer(true)} className="min-h-11 rounded-2xl bg-sea font-bold text-night">
          I'm interested
        </button>
      </div>
    </section>
  )
}
