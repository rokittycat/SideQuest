// Pinned under the top bar while a quest is active: where to, and time left.
import { countdown } from './copy'

export function QuestCapsule({ toName, deadline, now, onClick }: { toName: string; deadline: number; now: number; onClick: () => void }) {
  return (
    <button className="quest-capsule glass" onClick={onClick} aria-label={`Quest: walk to ${toName}. ${countdown(deadline - now)} left.`}>
      <span className="quest-capsule-dot" aria-hidden="true" />
      <span className="quest-capsule-to">Walk to {toName}<span className="quest-capsule-hint">It checks in when you arrive</span></span>
      <span className="quest-capsule-time">{countdown(deadline - now)}</span>
    </button>
  )
}
